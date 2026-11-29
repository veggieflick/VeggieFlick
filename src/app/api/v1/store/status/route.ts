import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { handle, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET() {
  return handle(async () => {
    let isStoreOpen = true;
    let announcementText = "Per-Order Delivery: ₹30 – ₹100 by distance across Chennai.";
    let announcementActive = true;
    let banners: unknown[] = [];

    try {
      const rows = await db
        .select()
        .from(appSettings)
        .where(inArray(appSettings.key, ["store_status", "store_announcement", "storefront_banners"]));

      const map = new Map(rows.map((r) => [r.key, r.value]));
      const statusRaw = map.get("store_status");
      if (statusRaw) {
        const parsed = JSON.parse(statusRaw) as { isOpen?: boolean };
        if (typeof parsed.isOpen === "boolean") isStoreOpen = parsed.isOpen;
      }

      const annRaw = map.get("store_announcement");
      if (annRaw) {
        const parsed = JSON.parse(annRaw) as { text?: string; active?: boolean };
        if (typeof parsed.text === "string") announcementText = parsed.text;
        if (typeof parsed.active === "boolean") announcementActive = parsed.active;
      }

      const bannerRaw = map.get("storefront_banners");
      if (bannerRaw) {
        const parsed = JSON.parse(bannerRaw);
        if (Array.isArray(parsed)) banners = parsed;
      }
    } catch (err) {
      console.warn("store status GET fallback:", err);
    }

    return ok({
      isStoreOpen,
      announcementText,
      announcementActive,
      banners,
    });
  });
}
