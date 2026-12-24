import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { uploadProductImageFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

const MAX_BYTES = 4 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);

/** POST /api/v1/rewards/upload — authenticated customer upload for WhatsApp Status screenshots. */
export async function POST(request: Request) {
  try {
    await requireUser();

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ success: false, error: { message: "No screenshot file provided" } }, { status: 400 });
    }
    if (!ALLOWED_MIME.has((file.type || "").toLowerCase())) {
      return NextResponse.json(
        { success: false, error: { message: "Please upload a JPG, PNG, or WebP screenshot." } },
        { status: 400 },
      );
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { success: false, error: { message: "Screenshot must be 4 MB or smaller." } },
        { status: 400 },
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const safeName = `reward-${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "")}`;
    const url = await uploadProductImageFile(buffer, safeName, file.type);

    return NextResponse.json({ success: true, data: { url } });
  } catch (err: any) {
    const status = err?.statusCode || (err?.code === "UNAUTHORIZED" ? 401 : 500);
    return NextResponse.json(
      { success: false, error: { message: err?.message || "Screenshot upload failed" } },
      { status },
    );
  }
}
