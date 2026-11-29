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
