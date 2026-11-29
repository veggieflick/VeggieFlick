import { ApiError, handle } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function POST() {
  return handle(async () => {
    throw new ApiError(
      "Direct passwordless login is disabled. Please use OTP verification via /api/v1/auth/send-otp.",
      410,
      "ENDPOINT_DISABLED",
    );
  });
}
