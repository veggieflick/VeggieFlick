import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    if (!id || !/^[a-zA-Z0-9_-]{8,80}$/.test(id)) {
      return NextResponse.json({ error: "Invalid media ID" }, { status: 400 });
    }

    const [row] = await db
      .select({ value: appSettings.value })
      .from(appSettings)
      .where(eq(appSettings.key, `media:${id}`))
      .limit(1);

    if (!row?.value) {
      return NextResponse.json({ error: "Image not found" }, { status: 404 });
    }

    const parsed = JSON.parse(row.value) as { contentType?: string; data?: string };
    if (!parsed?.data) {
      return NextResponse.json({ error: "Corrupt image payload" }, { status: 404 });
    }

    const buffer = Buffer.from(parsed.data, "base64");
    const contentType =
      parsed.contentType && parsed.contentType.startsWith("image/")
        ? parsed.contentType
        : "image/jpeg";

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(buffer.length),
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Failed to serve stored media:", error);
    return NextResponse.json({ error: "Failed to load image" }, { status: 500 });
  }
}
