import { NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth";
import { ok, handle, ApiError } from "@/lib/api";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getSmsConfig, sendSmsOtp, type Fast2SmsRoute } from "@/lib/services/sms";
import fs from "node:fs";
import path from "node:path";

async function saveSettingToDb(key: string, value: string) {
  await db
    .insert(appSettings)
    .values({ key, value, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value, updatedAt: new Date() },
    });
}

function updateEnvFile(updates: Record<string, string>) {
  try {
    const envPath = path.join(process.cwd(), ".env");
    let content = "";
    if (fs.existsSync(envPath)) {
      content = fs.readFileSync(envPath, "utf8");
    }

    const lines = content.split(/\r?\n/);
    const updatedKeys = new Set<string>();

    const newLines = lines.map((line) => {
      const match = line.match(/^([A-Za-z0-9_]+)\s*=\s*(.*)$/);
      if (match && Object.prototype.hasOwnProperty.call(updates, match[1])) {
        updatedKeys.add(match[1]);
        const val = updates[match[1]];
        return `${match[1]}=${val.includes(" ") ? `"${val}"` : val}`;
      }
      return line;
    });

    for (const [k, v] of Object.entries(updates)) {
      if (!updatedKeys.has(k) && v) {
        newLines.push(`${k}=${v.includes(" ") ? `"${v}"` : v}`);
      }
    }

    fs.writeFileSync(envPath, newLines.filter((l, i) => l !== "" || i < newLines.length - 1).join("\n") + "\n", "utf8");
  } catch (err) {
    console.warn("Could not write to .env (safe on read-only serverless):", err);
  }
}

export async function GET() {
  return handle(async () => {
    await requirePermission("orders.read");
    const config = await getSmsConfig();
    const apiKey = config.fast2smsApiKey || "";
    const maskedKey =
      apiKey.length > 8
        ? `${apiKey.slice(0, 4)}${"•".repeat(Math.min(16, apiKey.length - 8))}${apiKey.slice(-4)}`
        : apiKey
          ? "••••••••"
          : "";

    return ok({
      provider: config.provider,
      isConfigured: Boolean(config.fast2smsApiKey || config.msg91ApiKey),
      hasApiKey: Boolean(config.fast2smsApiKey),
      maskedKey,
      route: config.fast2smsRoute,
      senderId: config.fast2smsSenderId || "",
      templateId: config.fast2smsTemplateId || "",
    });
  });
}

export async function POST(req: NextRequest) {
  return handle(async () => {
    await requirePermission("orders.update");
    const body = await req.json();
    const {
      action,
      fast2smsApiKey,
      route,
      senderId,
      templateId,
      testPhone,
    } = body as {
      action: "save" | "test";
      fast2smsApiKey?: string;
      route?: Fast2SmsRoute;
      senderId?: string;
      templateId?: string;
      testPhone?: string;
    };

    if (action === "save") {
      const selectedRoute: Fast2SmsRoute =
        route === "q" || route === "otp" || route === "dlt" || route === "auto"
          ? route
          : "auto";

      let cleanApiKey = (fast2smsApiKey || "").trim();
      if (!cleanApiKey) {
        const existing = await db
          .select()
          .from(appSettings)
          .where(eq(appSettings.key, "fast2sms_api_key"));
        cleanApiKey = existing[0]?.value?.trim() || process.env.FAST2SMS_API_KEY || "";
      }

      if (!cleanApiKey) {
        throw new ApiError("Please provide your Fast2SMS API Key.", 400, "MISSING_API_KEY");
      }

      const cleanSenderId = (senderId || "").trim();
      const cleanTemplateId = (templateId || "").trim();

      if (selectedRoute === "dlt" && (!cleanSenderId || !cleanTemplateId)) {
        throw new ApiError(
          "DLT route requires both Sender ID and DLT Template/Message ID.",
          400,
          "MISSING_DLT_FIELDS"
        );
      }

      await saveSettingToDb("fast2sms_api_key", cleanApiKey);
      await saveSettingToDb("fast2sms_route", selectedRoute);
      await saveSettingToDb("fast2sms_sender_id", cleanSenderId);
      await saveSettingToDb("fast2sms_template_id", cleanTemplateId);

      process.env.FAST2SMS_API_KEY = cleanApiKey;
      process.env.FAST2SMS_ROUTE = selectedRoute;
      process.env.FAST2SMS_SENDER_ID = cleanSenderId;
      process.env.FAST2SMS_TEMPLATE_ID = cleanTemplateId;

      updateEnvFile({
        FAST2SMS_API_KEY: cleanApiKey,
        FAST2SMS_ROUTE: selectedRoute,
        FAST2SMS_SENDER_ID: cleanSenderId,
        FAST2SMS_TEMPLATE_ID: cleanTemplateId,
      });

      return ok({
        saved: true,
        route: selectedRoute,
        message: "Fast2SMS configuration saved to database and activated.",
      });
    }

    if (action === "test") {
      const targetPhone = (testPhone || "").trim();
      if (!targetPhone) {
        throw new ApiError("Enter a 10-digit mobile number to send a test OTP.", 400, "MISSING_TEST_PHONE");
      }

      const result = await sendSmsOtp(targetPhone, "123456");
      return ok({
        sent: result.success,
        provider: result.provider,
        route: result.route,
        requestId: result.requestId,
        message: result.success
          ? `Test OTP (123456) dispatched via Fast2SMS (${result.route?.toUpperCase()} route)!`
          : result.error || "Fast2SMS dispatch failed",
      });
    }

    throw new ApiError("Invalid action", 400, "INVALID_ACTION");
  });
}
