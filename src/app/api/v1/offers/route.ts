import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { promotionalOffers } from "@/db/schema";
import { handle, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

/** GET /api/v1/offers — public active promotional offers list. */
export async function GET() {
  return handle(async () => {
    const rows = await db
      .select({
        id: promotionalOffers.id,
        key: promotionalOffers.key,
        title: promotionalOffers.title,
        subtitle: promotionalOffers.subtitle,
        description: promotionalOffers.description,
        couponCode: promotionalOffers.couponCode,
        discountType: promotionalOffers.discountType,
        discountValue: promotionalOffers.discountValue,
        minOrderAmount: promotionalOffers.minOrderAmount,
        maxDiscount: promotionalOffers.maxDiscount,
        isAutoApply: promotionalOffers.isAutoApply,
        isProductCredit: promotionalOffers.isProductCredit,
        expiresAt: promotionalOffers.expiresAt,
        configJson: promotionalOffers.configJson,
      })
      .from(promotionalOffers)
      .where(eq(promotionalOffers.isActive, true))
      .orderBy(asc(promotionalOffers.sortOrder));

    const now = Date.now();
    const active = rows.filter((o) => !o.expiresAt || o.expiresAt.getTime() > now);
    return ok(active);
  });
}
