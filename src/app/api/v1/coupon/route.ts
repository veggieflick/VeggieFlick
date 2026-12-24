import { handle, ok, parseBody } from "@/lib/api";
import { applyCouponToCart, removeCouponFromCart } from "@/lib/services/cart";
import { couponSchema } from "@/lib/validation";
import { db } from "@/db";
import { coupons } from "@/db/schema";
import { and, eq, gt, isNull } from "drizzle-orm";
import { FALLBACK_COUPONS } from "@/lib/data/fallback-content";

export const dynamic = "force-dynamic";

/** GET /api/v1/coupon — public active campaign offers (excludes customer-locked private reward codes). */
export async function GET() {
  return handle(async () => {
    try {
      const rows = await db
        .select({
          couponCode: coupons.couponCode,
          title: coupons.title,
          description: coupons.description,
          discountType: coupons.discountType,
          discountValue: coupons.discountValue,
          minimumOrderAmount: coupons.minimumOrderAmount,
          maximumDiscount: coupons.maximumDiscount,
          expiryDate: coupons.expiryDate,
          campaignKey: coupons.campaignKey,
        })
        .from(coupons)
        .where(
          and(
            eq(coupons.status, "active"),
            gt(coupons.expiryDate, new Date()),
            isNull(coupons.assignedProfileId),
            isNull(coupons.assignedPhone),
          ),
        )
        .orderBy(coupons.minimumOrderAmount);
      if (rows && rows.length > 0) return ok(rows);
    } catch (err) {
      console.warn("api/v1/coupon GET error:", err);
    }
    return ok(FALLBACK_COUPONS);
  });
}

/** POST /api/v1/coupon — apply a coupon to the basket with strict backend validation. */
export async function POST(request: Request) {
  return handle(async () => {
    const { code } = await parseBody(request, couponSchema);
    return ok(await applyCouponToCart(code));
  });
}

/** DELETE /api/v1/coupon — remove the applied coupon. */
export async function DELETE() {
  return handle(async () => ok(await removeCouponFromCart()));
}
