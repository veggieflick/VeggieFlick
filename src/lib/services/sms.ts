import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { inArray } from "drizzle-orm";

export type Fast2SmsRoute = "auto" | "q" | "otp" | "dlt";

export type SmsConfig = {
  provider: "fast2sms" | "msg91" | "none";
  fast2smsApiKey?: string;
  fast2smsRoute: Fast2SmsRoute;
  fast2smsSenderId?: string;
  fast2smsTemplateId?: string;
  msg91ApiKey?: string;
  msg91TemplateId?: string;
};

export type SendSmsOtpResult = {
  success: boolean;
  provider: "fast2sms" | "msg91" | "none";
  route?: string;
  requestId?: string;
  error?: string;
};

function cleanStr(val: string | undefined | null): string | undefined {
  const trimmed = val?.trim();
  return trimmed ? trimmed : undefined;
}

export function normalizePhoneForSms(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export async function getSmsConfig(): Promise<SmsConfig> {
  const settingsMap: Record<string, string> = {};
  try {
    const rows = await db
      .select()
      .from(appSettings)
      .where(
        inArray(appSettings.key, [
          "fast2sms_api_key",
          "fast2sms_route",
          "fast2sms_sender_id",
          "fast2sms_template_id",
          "msg91_api_key",
          "msg91_template_id",
        ])
      );
    for (const r of rows) {
      if (r.value) settingsMap[r.key] = r.value.trim();
    }
  } catch (err) {
    console.warn("Failed to load SMS settings from DB:", err);
  }

  const fast2smsApiKey =
    cleanStr(process.env.FAST2SMS_API_KEY) || cleanStr(settingsMap.fast2sms_api_key);
  const rawRoute =
    cleanStr(process.env.FAST2SMS_ROUTE) || cleanStr(settingsMap.fast2sms_route) || "auto";
  const fast2smsRoute: Fast2SmsRoute =
    rawRoute === "q" || rawRoute === "otp" || rawRoute === "dlt" || rawRoute === "auto"
      ? rawRoute
      : "auto";
  const fast2smsSenderId =
    cleanStr(process.env.FAST2SMS_SENDER_ID) || cleanStr(settingsMap.fast2sms_sender_id);
  const fast2smsTemplateId =
    cleanStr(process.env.FAST2SMS_TEMPLATE_ID) || cleanStr(settingsMap.fast2sms_template_id);

  const msg91ApiKey =
    cleanStr(process.env.MSG91_API_KEY) || cleanStr(settingsMap.msg91_api_key);
  const msg91TemplateId =
    cleanStr(process.env.MSG91_TEMPLATE_ID) || cleanStr(settingsMap.msg91_template_id);

  if (fast2smsApiKey) {
    return {
      provider: "fast2sms",
      fast2smsApiKey,
      fast2smsRoute,
      fast2smsSenderId,
      fast2smsTemplateId,
      msg91ApiKey,
      msg91TemplateId,
    };
  }

  if (msg91ApiKey) {
    return {
      provider: "msg91",
      fast2smsRoute,
      msg91ApiKey,
      msg91TemplateId,
    };
  }

  return {
    provider: "none",
    fast2smsRoute,
  };
}

function formatFast2SmsError(data: unknown, httpStatus: number): string {
  if (data && typeof data === "object") {
    const obj = data as { message?: unknown; status_code?: unknown };
    if (Array.isArray(obj.message)) {
      const joined = obj.message.map(String).join(", ").trim();
      if (joined) return joined;
    }
    if (typeof obj.message === "string" && obj.message.trim()) {
      return obj.message.trim();
    }
  }
  return `Fast2SMS API returned HTTP ${httpStatus}`;
}

async function dispatchFast2SmsRoute(
  apiKey: string,
  route: "q" | "otp" | "dlt",
  cleanPhone: string,
  code: string,
  senderId?: string,
  templateId?: string
): Promise<SendSmsOtpResult> {
  let payload: Record<string, string>;

  if (route === "otp") {
    payload = {
      route: "otp",
      variables_values: code,
      flash: "0",
      numbers: cleanPhone,
    };
  } else if (route === "dlt") {
    if (!senderId || !templateId) {
      return {
        success: false,
        provider: "fast2sms",
        route,
        error:
          "Fast2SMS DLT route requires both Sender ID and DLT Message/Template ID in Admin Settings.",
      };
    }
    payload = {
      route: "dlt",
      sender_id: senderId,
      message: templateId,
      variables_values: code,
      flash: "0",
      numbers: cleanPhone,
    };
  } else {
    payload = {
      route: "q",
      message: `Your VeggieFlick OTP code is ${code}. Valid for 3 minutes. Do not share with anyone.`,
      language: "english",
      flash: "0",
      numbers: cleanPhone,
    };
  }

  const res = await fetch("https://www.fast2sms.com/dev/bulkV2", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      authorization: apiKey,
    },
    body: JSON.stringify(payload),
  });

  const text = await res.text();
  let json: { return?: boolean; request_id?: string; message?: unknown; status_code?: number } | null = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }

  if (res.ok && json && json.return === true) {
    return {
      success: true,
      provider: "fast2sms",
      route,
      requestId: json.request_id,
    };
  }

  const message = formatFast2SmsError(json, res.status);
  return {
    success: false,
    provider: "fast2sms",
    route,
    error: `Fast2SMS (${route.toUpperCase()} route): ${message}`,
  };
}

export async function sendSmsOtp(phone: string, code: string): Promise<SendSmsOtpResult> {
  const cleanPhone = normalizePhoneForSms(phone);
  if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
    return {
      success: false,
      provider: "none",
      error: "Please enter a valid 10-digit Indian mobile number.",
    };
  }

  const config = await getSmsConfig();

  if (config.provider === "fast2sms" && config.fast2smsApiKey) {
    try {
      if (config.fast2smsRoute === "auto") {
        // Try Quick SMS ("q") first; if Fast2SMS rejects because of route/DLT/website rules, fall back to "otp".
        const quickResult = await dispatchFast2SmsRoute(
          config.fast2smsApiKey,
          "q",
          cleanPhone,
          code
        );
        if (quickResult.success) return quickResult;

        const lowerErr = (quickResult.error || "").toLowerCase();
        // Do not retry if the API key itself is invalid or wallet balance is zero
        if (lowerErr.includes("invalid authentication") || lowerErr.includes("unauthorized")) {
          return quickResult;
        }

        const otpResult = await dispatchFast2SmsRoute(
          config.fast2smsApiKey,
          "otp",
          cleanPhone,
          code
        );
        if (otpResult.success) return otpResult;

        return {
          success: false,
          provider: "fast2sms",
          error: `${quickResult.error} | Fallback ${otpResult.error}`,
        };
      }

      return await dispatchFast2SmsRoute(
        config.fast2smsApiKey,
        config.fast2smsRoute,
        cleanPhone,
        code,
        config.fast2smsSenderId,
        config.fast2smsTemplateId
      );
    } catch (err) {
      return {
        success: false,
        provider: "fast2sms",
        error: err instanceof Error ? `Fast2SMS request failed: ${err.message}` : "Fast2SMS network error",
      };
    }
  }

  if (config.provider === "msg91" && config.msg91ApiKey) {
    try {
      const res = await fetch(
        `https://control.msg91.com/api/v5/otp?template_id=${encodeURIComponent(
          config.msg91TemplateId || ""
        )}&mobile=91${cleanPhone}&otp=${code}`,
        {
          method: "POST",
          headers: {
            authkey: config.msg91ApiKey,
            "Content-Type": "application/json",
          },
        }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.type !== "error") {
        return {
          success: true,
          provider: "msg91",
          route: "msg91_otp",
          requestId: data?.request_id,
        };
      }
      return {
        success: false,
        provider: "msg91",
        error: data?.message || `MSG91 API error (${res.status})`,
      };
    } catch (err) {
      return {
        success: false,
        provider: "msg91",
        error: err instanceof Error ? err.message : "MSG91 network error",
      };
    }
  }

  return {
    success: false,
    provider: "none",
    error:
      "Fast2SMS API key is not configured yet. Please add it in Admin Settings -> SMS & Fast2SMS OTP (or set FAST2SMS_API_KEY in environment).",
  };
}

/* -------------------------------------------------------------------------- */
/* 2Factor.in AUTOGEN + VERIFY SMS OTP Integration (Server-Side Only)         */
/* -------------------------------------------------------------------------- */

const TWOFACTOR_TIMEOUT_MS = 10_000;

export type TwoFactorSendResult = {
  success: boolean;
  sessionId?: string;
  error?: string;
  code?: "MISSING_CONFIG" | "INVALID_PHONE" | "GATEWAY_AUTH" | "TIMEOUT" | "UPSTREAM_ERROR";
};

export type TwoFactorVerifyResult = {
  status: "matched" | "mismatch" | "expired" | "error";
  error?: string;
};

async function getTwoFactorApiKey(): Promise<string | undefined> {
  const fromEnv = cleanStr(process.env.TWOFACTOR_API_KEY)?.replace(/^['"]|['"]$/g, "").trim();
  if (fromEnv) return fromEnv;

  try {
    const rows = await db
      .select({ value: appSettings.value })
      .from(appSettings)
      .where(inArray(appSettings.key, ["twofactor_api_key"]))
      .limit(1);
    const fromDb = cleanStr(rows[0]?.value)?.replace(/^['"]|['"]$/g, "").trim();
    if (fromDb) return fromDb;
  } catch (err) {
    console.warn("Could not load 2Factor key from app_settings:", err instanceof Error ? err.message : "unknown");
  }

  return undefined;
}

function redactTwoFactorSecret(message: string, apiKey?: string): string {
  let clean = message;
  if (apiKey) {
    clean = clean.split(apiKey).join("[REDACTED]");
    clean = clean.split(encodeURIComponent(apiKey)).join("[REDACTED]");
  }
  return clean.replace(/\/API\/V1\/[^/]+/gi, "/API/V1/[REDACTED]");
}

function isTimeoutError(err: unknown): boolean {
  return (
    err instanceof Error &&
    (err.name === "TimeoutError" || err.name === "AbortError" || err.message.toLowerCase().includes("aborted"))
  );
}

export async function sendTwoFactorOtp(phone: string): Promise<TwoFactorSendResult> {
  const cleanPhone = normalizePhoneForSms(phone);
  if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
    return {
      success: false,
      code: "INVALID_PHONE",
      error: "Please enter a valid 10-digit Indian mobile number.",
    };
  }

  const apiKey = await getTwoFactorApiKey();
  if (!apiKey) {
    return {
      success: false,
      code: "MISSING_CONFIG",
      error: "SMS verification service is not configured on the server.",
    };
  }

  try {
    const endpoint = `https://2factor.in/API/V1/${encodeURIComponent(apiKey)}/SMS/+91${cleanPhone}/AUTOGEN`;
    const res = await fetch(endpoint, {
      method: "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(TWOFACTOR_TIMEOUT_MS),
    });

    const rawText = await res.text();
    let json: { Status?: unknown; Details?: unknown } | null = null;
    try {
      json = JSON.parse(rawText);
    } catch {
      json = null;
    }

    const status = typeof json?.Status === "string" ? json.Status.trim() : "";
    const details = typeof json?.Details === "string" ? json.Details.trim() : "";

    if (res.ok && status === "Success" && details) {
      return {
        success: true,
        sessionId: details,
      };
    }

    const lowerDetails = details.toLowerCase();
    if (lowerDetails.includes("invalid api key")) {
      console.error("2Factor AUTOGEN rejected API credentials (status:", res.status, ")");
      return {
        success: false,
        code: "GATEWAY_AUTH",
        error: "SMS authentication service is temporarily unavailable. Please contact support.",
      };
    }

    const safeDetail = details
      ? redactTwoFactorSecret(details, apiKey)
      : `Unable to send OTP via SMS service (HTTP ${res.status}).`;

    console.warn("2Factor AUTOGEN failed:", { status: res.status, detail: safeDetail });
    return {
      success: false,
      code: "UPSTREAM_ERROR",
      error: safeDetail,
    };
  } catch (err) {
    if (isTimeoutError(err)) {
      console.warn("2Factor AUTOGEN request timed out");
      return {
        success: false,
        code: "TIMEOUT",
        error: "SMS service timed out. Please try again in a moment.",
      };
    }
    const safeMsg = err instanceof Error ? redactTwoFactorSecret(err.message, apiKey) : "Network error";
    console.error("2Factor AUTOGEN network error:", safeMsg);
    return {
      success: false,
      code: "UPSTREAM_ERROR",
      error: "Unable to reach SMS service right now. Please try again shortly.",
    };
  }
}

export async function verifyTwoFactorOtp(sessionId: string, otpCode: string): Promise<TwoFactorVerifyResult> {
  const cleanSessionId = sessionId.trim();
  const cleanCode = otpCode.trim();

  if (!cleanSessionId || !/^\d{4,8}$/.test(cleanCode)) {
    return {
      status: "mismatch",
      error: "Invalid verification code format.",
    };
  }

  const apiKey = await getTwoFactorApiKey();
  if (!apiKey) {
    return {
      status: "error",
      error: "SMS verification service is not configured on the server.",
    };
  }

  try {
    const endpoint = `https://2factor.in/API/V1/${encodeURIComponent(apiKey)}/SMS/VERIFY/${encodeURIComponent(
      cleanSessionId
    )}/${encodeURIComponent(cleanCode)}`;

    let res: Response;
    let json: { Status?: unknown; Details?: unknown } | null = null;
    let status = "";
    let details = "";

    for (let attempt = 0; attempt < 2; attempt += 1) {
      res = await fetch(endpoint, {
        method: "GET",
        cache: "no-store",
        signal: AbortSignal.timeout(TWOFACTOR_TIMEOUT_MS),
      });

      const rawText = await res.text();
      json = null;
      try {
        json = JSON.parse(rawText);
      } catch {
        json = null;
      }

      status = typeof json?.Status === "string" ? json.Status.trim() : "";
      details = typeof json?.Details === "string" ? json.Details.trim() : "";

      if (res.ok && status === "Success" && details === "OTP Matched") {
        return { status: "matched" };
      }

      const lowerCheck = details.toLowerCase();
      const maybePropagationLag =
        lowerCheck.includes("no entry exists") || lowerCheck.includes("invalid api / sessionid");

      if (attempt === 0 && maybePropagationLag) {
        await new Promise((resolve) => setTimeout(resolve, 600));
        continue;
      }
      break;
    }

    const lower = details.toLowerCase();
    if (
      lower.includes("expired") ||
      lower.includes("no entry exists") ||
      lower.includes("invalid api / sessionid") ||
      lower.includes("already verified")
    ) {
      return {
        status: "expired",
        error: "Your OTP has expired or is no longer valid. Please request a new code.",
      };
    }

    if (lower.includes("invalid api key")) {
      console.error("2Factor VERIFY rejected API credentials (status:", res!.status, ")");
      return {
        status: "error",
        error: "SMS authentication service is temporarily unavailable. Please try again later.",
      };
    }

    if (lower.includes("mismatch") || status === "Error") {
      return {
        status: "mismatch",
        error: "Incorrect OTP code. Please check the SMS and try again.",
      };
    }

    console.warn("2Factor VERIFY unexpected upstream response:", { httpStatus: res!.status });
    return {
      status: "error",
      error: "Could not verify OTP with SMS gateway right now. Please try again.",
    };
  } catch (err) {
    if (isTimeoutError(err)) {
      console.warn("2Factor VERIFY request timed out");
      return {
        status: "error",
        error: "Verification request timed out. Please try again.",
      };
    }
    const safeMsg = err instanceof Error ? redactTwoFactorSecret(err.message, apiKey) : "Network error";
    console.error("2Factor VERIFY network error:", safeMsg);
    return {
      status: "error",
      error: "Unable to verify OTP right now due to a network error. Please try again.",
    };
  }
}
