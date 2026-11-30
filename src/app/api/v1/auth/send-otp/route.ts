import { and, desc, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { otpCodes } from "@/db/schema";
import { ApiError, fail, handle, ok } from "@/lib/api";
import { generateOtp, hashOtp, sealOtpSession } from "@/lib/auth";
import { sendOtpSchema } from "@/lib/validation";
import { sendEmail } from "@/lib/services/email";
import { sendTwoFactorOtp } from "@/lib/services/sms";

export const dynamic = "force-dynamic";

const OTP_TTL_SECONDS = 300; // 5 minutes
const RESEND_AFTER_SECONDS = 30;
const WINDOW_MINUTES = 15;
const MAX_PER_IDENTIFIER_WINDOW = 5;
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

    const parsed = sendOtpSchema.safeParse(raw);
    if (!parsed.success) {
      throw new ApiError(
        parsed.error.issues.map((i) => i.message).join("; "),
        422,
        "VALIDATION_ERROR"
      );
    }

    checkIpRateLimit(request);

    const cleanEmail = parsed.data.email ? parsed.data.email.toLowerCase().trim() : null;
    const cleanPhone = !cleanEmail && parsed.data.phone ? parsed.data.phone.trim() : null;
    const identifier = cleanEmail || cleanPhone!;
    const windowStart = new Date(Date.now() - WINDOW_MINUTES * 60 * 1000);

    // 1. Authoritative PostgreSQL checks: resend cooldown & rate limit
    let recentRows: Array<{ id: string; createdAt: Date }>;
    try {
      recentRows = await db
        .select({ id: otpCodes.id, createdAt: otpCodes.createdAt })
        .from(otpCodes)
        .where(and(eq(otpCodes.phone, identifier), gt(otpCodes.createdAt, windowStart)))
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

    if (recentRows.length >= MAX_PER_IDENTIFIER_WINDOW) {
      throw new ApiError(
        `Too many OTP requests. Please try again after ${WINDOW_MINUTES} minutes.`,
        429,
        "RATE_LIMIT_EXCEEDED"
      );
    }

    // 2. Dispatch via requested channel (Gmail/Email OTP OR 2Factor Mobile OTP)
    let storedCodeHash: string;

    if (cleanEmail) {
      const code = generateOtp(6);
      const emailResult = await sendEmail({
        to: cleanEmail,
        subject: `${code} is your VeggieFlick Login Code`,
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 500px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
            <div style="text-align: center; margin-bottom: 20px;">
              <h1 style="color: #065f46; font-size: 24px; margin: 0; font-weight: 800;">VeggieFlick</h1>
              <p style="color: #64748b; font-size: 13px; margin-top: 4px;">Fresh Cut Veggies Delivered Fast</p>
            </div>
            <p style="color: #334155; font-size: 15px; line-height: 1.5;">Hello,</p>
            <p style="color: #334155; font-size: 14px; line-height: 1.5;">Your 6-digit verification code to sign in to VeggieFlick is:</p>
            <div style="background-color: #ecfdf5; border: 2px dashed #059669; padding: 18px; border-radius: 10px; text-align: center; margin: 24px 0;">
              <span style="font-size: 34px; font-weight: 800; letter-spacing: 8px; color: #065f46; font-family: monospace;">${code}</span>
            </div>
            <p style="color: #64748b; font-size: 12px; line-height: 1.5;">This code is valid for 5 minutes. For your security, do not share this code with anyone.</p>
            <hr style="border: 0; border-top: 1px solid #f1f5f9; margin: 24px 0;" />
            <p style="color: #94a3b8; font-size: 11px; text-align: center;">VeggieFlick - Koyambedu & K.K. Nagar Hubs, Chennai.</p>
          </div>
        `,
        text: `Your VeggieFlick verification code is ${code}. Valid for 5 minutes.`,
      });

      if (!emailResult.success) {
        throw new ApiError(
          emailResult.error || `Failed to deliver email OTP to ${cleanEmail}. Please check Gmail settings in Admin Settings.`,
          502,
          "EMAIL_DISPATCH_FAILED"
        );
      }

      storedCodeHash = `hmac_v1:${hashOtp(identifier, code)}`;
    } else {
      const smsResult = await sendTwoFactorOtp(cleanPhone!);
      if (!smsResult.success || !smsResult.sessionId) {
        const status = smsResult.code === "TIMEOUT" ? 504 : smsResult.code === "INVALID_PHONE" ? 422 : 502;
        throw new ApiError(
          smsResult.error || "Unable to send mobile OTP right now. Please try again.",
          status,
          smsResult.code || "SMS_DISPATCH_FAILED"
        );
      }

      storedCodeHash = sealOtpSession(smsResult.sessionId);
    }

    // 3. Persist atomically in PostgreSQL (sole authoritative OTP store)
    const expiresAt = new Date(Date.now() + OTP_TTL_SECONDS * 1000);

    try {
      const inserted = await db.transaction(async (tx) => {
        await tx
          .update(otpCodes)
          .set({ consumed: true })
          .where(and(eq(otpCodes.phone, identifier), eq(otpCodes.consumed, false)));

        const [row] = await tx
          .insert(otpCodes)
          .values({
            phone: identifier,
            email: cleanEmail,
            codeHash: storedCodeHash,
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
      email: cleanEmail,
      identifier,
      expiresIn: OTP_TTL_SECONDS,
      resendAfter: RESEND_AFTER_SECONDS,
      channel: cleanEmail ? "email" : "sms",
      message: cleanEmail
        ? `6-digit verification code sent to ${cleanEmail}. Please check your Gmail inbox.`
        : `6-digit verification code sent to +91 ${cleanPhone}.`,
    });
  });
}
