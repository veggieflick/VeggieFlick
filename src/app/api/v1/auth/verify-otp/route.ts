import { and, desc, eq, gte, like, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { otpCodes, profiles } from "@/db/schema";
import { ApiError, fail, handle, ok } from "@/lib/api";
import { AppRole, issueSession, readGuestToken, unsealOtpSession } from "@/lib/auth";
import { mergeGuestCart } from "@/lib/services/cart";
import { verifyTwoFactorOtp } from "@/lib/services/sms";
import { verifyOtpSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

const MAX_VERIFY_ATTEMPTS = 5;

/**
 * Resolve or create a customer profile strictly for the verified 10-digit Indian mobile number.
 * Kept isolated to the mobile OTP verification route so shared auth helpers remain untouched.
 */
async function resolveOrCreateMobileCustomerProfile(cleanPhone: string, fullName?: string) {
  const cleanName = fullName?.trim();

  const [existing] = await db
    .select()
    .from(profiles)
    .where(or(eq(profiles.phone, cleanPhone), like(profiles.phone, `%${cleanPhone}`)))
    .limit(1);

  if (existing) {
    if (existing.status !== "active") {
      throw new ApiError("Your customer account has been disabled. Please contact support.", 403, "ACCOUNT_INACTIVE");
    }

    const updatedName =
      cleanName && existing.fullName === "Customer" ? cleanName : existing.fullName;

    await db
      .update(profiles)
      .set({
        fullName: updatedName,
        lastLoginAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, existing.id))
      .catch(() => undefined);

    return {
      profile: { ...existing, fullName: updatedName },
      isNewCustomer: false,
    };
  }

  try {
    const [created] = await db
      .insert(profiles)
      .values({
        fullName: cleanName || "Customer",
        phone: cleanPhone,
        email: null,
        role: "customer",
        lastLoginAt: new Date(),
      })
      .returning();

    if (created) {
      return { profile: created, isNewCustomer: true };
    }
  } catch (err) {
    // Handle concurrent first-time signup race on unique phone index cleanly
    const [raced] = await db
      .select()
      .from(profiles)
      .where(or(eq(profiles.phone, cleanPhone), like(profiles.phone, `%${cleanPhone}`)))
      .limit(1);

    if (raced) {
      if (raced.status !== "active") {
        throw new ApiError("Your customer account has been disabled. Please contact support.", 403, "ACCOUNT_INACTIVE");
      }
      return { profile: raced, isNewCustomer: false };
    }

    console.error("Failed creating customer profile after OTP match:", err instanceof Error ? err.message : "unknown");
    throw new ApiError("Could not complete customer registration. Please try again.", 500, "PROFILE_RESOLUTION_FAILED");
  }

  throw new ApiError("Could not complete customer registration. Please try again.", 500, "PROFILE_RESOLUTION_FAILED");
}

export async function POST(request: Request) {
  return handle(async () => {
    let raw: unknown;
    try {
      raw = await request.json();
    } catch {
      throw new ApiError("Request body must be valid JSON", 400, "INVALID_JSON");
    }

    if (raw && typeof raw === "object" && "email" in raw && (raw as { email?: unknown }).email) {
      throw new ApiError(
        "Email OTP verification is disabled. Please sign in with your Indian mobile number.",
        400,
        "EMAIL_OTP_DISABLED"
      );
    }

    const parsed = verifyOtpSchema.safeParse(raw);
    if (!parsed.success) {
      throw new ApiError(
        parsed.error.issues.map((i) => i.message).join("; "),
        422,
        "VALIDATION_ERROR"
      );
    }

    const { phone: cleanPhone, code, fullName, rememberMe } = parsed.data;

    // 1. Authoritative PostgreSQL OTP lookup (no in-memory fallback)
    let latestRecord: typeof otpCodes.$inferSelect | undefined;
    try {
      const [row] = await db
        .select()
        .from(otpCodes)
        .where(and(eq(otpCodes.phone, cleanPhone), eq(otpCodes.consumed, false)))
        .orderBy(desc(otpCodes.createdAt))
        .limit(1);
      latestRecord = row;
    } catch (err) {
      console.error("verifyOtp DB lookup failed:", err instanceof Error ? err.message : "unknown");
      throw new ApiError("OTP verification storage is temporarily unavailable. Please try again.", 503, "OTP_STORAGE_UNAVAILABLE");
    }

    if (!latestRecord) {
      throw new ApiError("No active OTP found. Please request a new verification code.", 400, "NO_ACTIVE_OTP");
    }

    const now = new Date();
    if (latestRecord.expiresAt < now) {
      await db
        .update(otpCodes)
        .set({ consumed: true })
        .where(and(eq(otpCodes.id, latestRecord.id), eq(otpCodes.consumed, false)))
        .catch(() => undefined);
      throw new ApiError("Your OTP has expired. Please request a new verification code.", 400, "OTP_EXPIRED");
    }

    if (latestRecord.attempts >= MAX_VERIFY_ATTEMPTS) {
      await db
        .update(otpCodes)
        .set({ consumed: true })
        .where(and(eq(otpCodes.id, latestRecord.id), eq(otpCodes.consumed, false)))
        .catch(() => undefined);
      return fail(
        "Maximum verification attempts reached. Please request a new OTP.",
        429,
        "OTP_MAX_ATTEMPTS",
        { remainingAttempts: 0 }
      );
    }

    // 2. Atomic PostgreSQL compare-and-swap attempt reservation:
    //    Guarantees concurrent brute-force requests cannot exceed MAX_VERIFY_ATTEMPTS.
    const [reserved] = await db
      .update(otpCodes)
      .set({ attempts: sql`${otpCodes.attempts} + 1` })
      .where(
        and(
          eq(otpCodes.id, latestRecord.id),
          eq(otpCodes.consumed, false),
          gte(otpCodes.expiresAt, now),
          lt(otpCodes.attempts, MAX_VERIFY_ATTEMPTS)
        )
      )
      .returning({
        id: otpCodes.id,
        codeHash: otpCodes.codeHash,
        attempts: otpCodes.attempts,
      });

    if (!reserved) {
      const [current] = await db
        .select({
          consumed: otpCodes.consumed,
          attempts: otpCodes.attempts,
          expiresAt: otpCodes.expiresAt,
        })
        .from(otpCodes)
        .where(eq(otpCodes.id, latestRecord.id))
        .limit(1);

      if (current && current.expiresAt < new Date()) {
        throw new ApiError("Your OTP has expired. Please request a new verification code.", 400, "OTP_EXPIRED");
      }
      if (current && current.attempts >= MAX_VERIFY_ATTEMPTS) {
        return fail(
          "Maximum verification attempts reached. Please request a new OTP.",
          429,
          "OTP_MAX_ATTEMPTS",
          { remainingAttempts: 0 }
        );
      }
      throw new ApiError(
        "This OTP session has already been used or replaced. Please request a new code.",
        409,
        "OTP_ALREADY_USED"
      );
    }

    // 3. Unseal encrypted 2Factor session ID stored in otp_codes.code_hash
    const sessionId = unsealOtpSession(reserved.codeHash);
    if (!sessionId) {
      await db
        .update(otpCodes)
        .set({ consumed: true })
        .where(eq(otpCodes.id, reserved.id))
        .catch(() => undefined);
      throw new ApiError("OTP session is invalid or expired. Please request a new code.", 400, "OTP_EXPIRED");
    }

    // 4. Verify OTP strictly via 2Factor VERIFY endpoint
    const verifyResult = await verifyTwoFactorOtp(sessionId, code);

    if (verifyResult.status === "error") {
      // Do not burn user verification attempts on upstream network/timeout glitches
      await db
        .update(otpCodes)
        .set({ attempts: sql`GREATEST(0, ${otpCodes.attempts} - 1)` })
        .where(eq(otpCodes.id, reserved.id))
        .catch(() => undefined);

      throw new ApiError(
        verifyResult.error || "Unable to verify OTP with SMS service. Please try again.",
        502,
        "SMS_VERIFY_FAILED"
      );
    }

    if (verifyResult.status === "expired") {
      await db
        .update(otpCodes)
        .set({ consumed: true })
        .where(eq(otpCodes.id, reserved.id))
        .catch(() => undefined);

      throw new ApiError(
        verifyResult.error || "Your OTP has expired. Please request a new verification code.",
        400,
        "OTP_EXPIRED"
      );
    }

    if (verifyResult.status !== "matched") {
      const remaining = Math.max(0, MAX_VERIFY_ATTEMPTS - reserved.attempts);
      if (remaining <= 0) {
        await db
          .update(otpCodes)
          .set({ consumed: true })
          .where(eq(otpCodes.id, reserved.id))
          .catch(() => undefined);

        return fail(
          "Maximum verification attempts reached. Please request a new OTP.",
          429,
          "OTP_MAX_ATTEMPTS",
          { remainingAttempts: 0 }
        );
      }

      return fail(
        `Incorrect OTP code. ${remaining} ${remaining === 1 ? "attempt" : "attempts"} remaining.`,
        400,
        "INVALID_OTP",
        { remainingAttempts: remaining }
      );
    }

    // 5. Database-level concurrency guard:
    //    Only a single request can atomically flip consumed: false -> true and proceed to issue a session.
    const [claimed] = await db
      .update(otpCodes)
      .set({ consumed: true })
      .where(and(eq(otpCodes.id, reserved.id), eq(otpCodes.consumed, false)))
      .returning({ id: otpCodes.id });

    if (!claimed) {
      throw new ApiError(
        "This OTP has already been verified. Please sign in or request a new code.",
        409,
        "OTP_ALREADY_USED"
      );
    }

    // 6. Isolated customer profile lookup/creation + cart merge + session issuance
    const { profile, isNewCustomer } = await resolveOrCreateMobileCustomerProfile(cleanPhone, fullName);

    const sessionUser = {
      id: profile.id,
      name: profile.fullName,
      phone: profile.phone,
      email: profile.email ?? null,
      role: (profile.role as AppRole) ?? "customer",
    };

    const guestToken = await readGuestToken().catch(() => null);
    await mergeGuestCart(profile.id, guestToken).catch(() => undefined);

    await issueSession(sessionUser, rememberMe);

    return ok({
      isNewCustomer,
      user: {
        id: sessionUser.id,
        fullName: sessionUser.name,
        phone: sessionUser.phone,
        email: sessionUser.email,
        role: sessionUser.role,
        loyaltyTier: profile.loyaltyTier ?? "Bronze",
      },
    });
  });
}
