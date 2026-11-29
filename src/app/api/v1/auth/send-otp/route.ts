import { and, desc, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { otpCodes } from "@/db/schema";
import { ApiError, fail, handle, ok } from "@/lib/api";
import { sealOtpSession } from "@/lib/auth";
import { sendOtpSchema } from "@/lib/validation";
import { sendTwoFactorOtp } from "@/lib/services/sms";

export const dynamic = "force-dynamic";

const OTP_TTL_SECONDS = 300; // 5 minutes
const RESEND_AFTER_SECONDS = 30;
const WINDOW_MINUTES = 15;
const MAX_PER_PHONE_WINDOW = 5;
const MAX_PER_IP_WINDOW = 15;

const globalForSendOtpIp = globalThis as typeof globalThis & {
  __veggieflickOtpIpLimiter?: Map<string, number[]>;
};

const ipRequestLog = globalForSendOtpIp.__veggieflickOtpIpLimiter ?? new Map<string, number[]>();
if (process.env.NODE_ENV !== "production") {
  globalForSendOtpIp.__veggieflickOtpIpLimiter = ipRequestLog;
}

function checkIpRateLimit(request: Request): void {
  const forwarded = request.headers.get("x-forwarded-for") || "";
  const ip = forwarded.split(",")[0]?.trim() || request.headers.get("x-real-ip")?.trim() || "";
  if (!ip) return;

  const now = Date.now();
  const cutoff = now - WINDOW_MINUTES * 60 * 1000;
  const recent = (ipRequestLog.get(ip) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= MAX_PER_IP_WINDOW) {
    throw new ApiError("Too many OTP requests from this network. Please try again later.", 429, "RATE_LIMIT_EXCEEDED");
  }
  recent.push(now);
  ipRequestLog.set(ip, recent);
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
        "Email OTP is disabled. Please sign in using your Indian mobile number.",
        400,
        "EMAIL_OTP_DISABLED"
      );
    }

    const parsed = sendOtpSchema.safeParse(raw);
    if (!parsed.success) {
      throw new ApiError(
        parsed.error.issues.map((i) => i.message).join("; "),
        422,
        "VALIDATION_ERROR"
      );
    }

    checkIpRateLimit(request);

    const cleanPhone = parsed.data.phone;
    const windowStart = new Date(Date.now() - WINDOW_MINUTES * 60 * 1000);

    // 1. Authoritative PostgreSQL checks: resend cooldown & rate limit (no in-memory OTP fallback)
    let recentRows: Array<{ id: string; createdAt: Date }>;
    try {
      recentRows = await db
        .select({ id: otpCodes.id, createdAt: otpCodes.createdAt })
        .from(otpCodes)
        .where(and(eq(otpCodes.phone, cleanPhone), gt(otpCodes.createdAt, windowStart)))
        .orderBy(desc(otpCodes.createdAt));
    } catch (err) {
      console.error("sendOtp DB query failed:", err instanceof Error ? err.message : "unknown");
      throw new ApiError("OTP service storage is temporarily unavailable. Please try again.", 503, "OTP_STORAGE_UNAVAILABLE");
    }

    const latest = recentRows[0];
    if (latest) {
      const elapsedSec = Math.floor((Date.now() - latest.createdAt.getTime()) / 1000);
      if (elapsedSec < RESEND_AFTER_SECONDS) {
        const retryAfter = Math.max(1, RESEND_AFTER_SECONDS - elapsedSec);
        return fail(
          `Please wait ${retryAfter} seconds before requesting another OTP.`,
          429,
          "OTP_COOLDOWN",
          { retryAfter }
        );
      }
    }

    if (recentRows.length >= MAX_PER_PHONE_WINDOW) {
      throw new ApiError(
        `Too many OTP requests for this number. Please try again after ${WINDOW_MINUTES} minutes.`,
        429,
        "RATE_LIMIT_EXCEEDED"
      );
    }

    // 2. Dispatch Mobile SMS OTP strictly via 2Factor AUTOGEN (never falls back to email)
    const smsResult = await sendTwoFactorOtp(cleanPhone);
    if (!smsResult.success || !smsResult.sessionId) {
      const status = smsResult.code === "TIMEOUT" ? 504 : smsResult.code === "INVALID_PHONE" ? 422 : 502;
      throw new ApiError(
        smsResult.error || "Unable to send SMS OTP right now. Please try again.",
        status,
        smsResult.code || "SMS_DISPATCH_FAILED"
      );
    }

    // 3. Seal 2Factor otp_session_id & persist atomically in PostgreSQL (sole authoritative OTP store)
    const sealedSession = sealOtpSession(smsResult.sessionId);
    const expiresAt = new Date(Date.now() + OTP_TTL_SECONDS * 1000);

    try {
      const inserted = await db.transaction(async (tx) => {
        await tx
          .update(otpCodes)
          .set({ consumed: true })
          .where(and(eq(otpCodes.phone, cleanPhone), eq(otpCodes.consumed, false)));

        const [row] = await tx
          .insert(otpCodes)
          .values({
            phone: cleanPhone,
            email: null,
            codeHash: sealedSession,
            attempts: 0,
            consumed: false,
            expiresAt,
          })
          .returning({ id: otpCodes.id });

        return row;
      });

      if (!inserted?.id) {
        throw new Error("Missing inserted OTP record id");
      }
    } catch (err) {
      console.error("sendOtp DB persistence failed:", err instanceof Error ? err.message : "unknown");
      throw new ApiError("Could not initialize OTP session. Please try again.", 503, "OTP_STORAGE_UNAVAILABLE");
    }

    return ok({
      phone: cleanPhone,
      expiresIn: OTP_TTL_SECONDS,
      resendAfter: RESEND_AFTER_SECONDS,
      channel: "sms",
      message: `6-digit verification code sent to +91 ${cleanPhone}.`,
    });
  });
}
