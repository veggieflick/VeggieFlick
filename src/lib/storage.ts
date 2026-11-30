import { randomUUID } from "node:crypto";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { db } from "@/db";
import { appSettings } from "@/db/schema";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://qteotyhogcsucfumsbxr.supabase.co";
const supabaseKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

export const supabase = createClient(supabaseUrl, supabaseKey || "dummy-anon-key-for-build");

/**
 * Upload product image durably.
 * Uses Supabase Storage when credentials exist, and stores permanently in PostgreSQL app_settings
 * served via /api/v1/media/[id] so uploads never vanish on ephemeral serverless containers.
 */
export async function uploadProductImageFile(
  buffer: Buffer,
  originalFilename: string,
  contentType: string
): Promise<string> {
  const safeContentType =
    contentType && contentType.startsWith("image/") ? contentType : "image/jpeg";
  const ext = path.extname(originalFilename) || ".jpg";
  const cleanBaseName =
    path.basename(originalFilename, ext).toLowerCase().replace(/[^a-z0-9]/g, "-") || "product";
  const filename = `${cleanBaseName}-${Date.now()}${ext}`;
  const bucketName = "product-images";

  // 1. Try Supabase Storage bucket if a real key is configured
  if (supabaseKey && supabaseKey !== "dummy-anon-key-for-build") {
    try {
      const { data, error } = await supabase.storage
        .from(bucketName)
        .upload(filename, buffer, {
          contentType: safeContentType,
          upsert: true,
        });

      if (!error && data) {
        const { data: publicUrlData } = supabase.storage
          .from(bucketName)
          .getPublicUrl(filename);

        if (publicUrlData?.publicUrl) {
          return publicUrlData.publicUrl;
        }
      }
    } catch (err) {
      console.warn("Supabase Storage upload skipped, saving durably to PostgreSQL media:", err);
    }
  }

  // 2. Durable PostgreSQL storage (persists forever across Vercel deploys and serverless restarts)
  const mediaId = randomUUID();
  const payload = JSON.stringify({
    contentType: safeContentType,
    filename,
    data: buffer.toString("base64"),
  });

  await db
    .insert(appSettings)
    .values({
      key: `media:${mediaId}`,
      value: payload,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value: payload, updatedAt: new Date() },
    });

  return `/api/v1/media/${mediaId}`;
}
