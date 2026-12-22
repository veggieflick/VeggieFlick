import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { handle, ok } from "@/lib/api";
import { formatDeliveryChargeBanner } from "@/lib/delivery-slabs";
import { getDeliveryChargeConfig } from "@/lib/services/delivery";

export const dynamic = "force-dynamic";

export async function GET() {
  return handle(async () => {
    const deliveryConfig = await getDeliveryChargeConfig();
    const deliveryBanner = formatDeliveryChargeBanner(deliveryConfig);

    let isStoreOpen = true;
    let announcementText = deliveryBanner;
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
        if (typeof parsed.text === "string" && parsed.text.trim()) announcementText = parsed.text;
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
      deliveryBanner,
      deliveryConfig,
      banners,
    });
  });
}
