import { and, desc, eq, ne, or } from "drizzle-orm";
import { db } from "@/db";
import { coupons, orders, rewardClaims } from "@/db/schema";
import { ApiError, created, handle, ok, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { normalizePhone10 } from "@/lib/services/offers";
import { rewardClaimCreateSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

/** GET /api/v1/rewards — logged-in customer's reward claims, eligible orders, and assigned coupons. */
export async function GET() {
  return handle(async () => {
    const session = await requireUser();
    const phone10 = normalizePhone10(session.phone);

    const [claims, userOrders, userCoupons] = await Promise.all([
      db
        .select({
          claim: rewardClaims,
          couponCode: coupons.couponCode,
          couponExpiry: coupons.expiryDate,
          couponUsedCount: coupons.usedCount,
          couponUsageLimit: coupons.usageLimit,
          discountValue: coupons.discountValue,
        })
        .from(rewardClaims)
        .leftJoin(coupons, eq(coupons.id, rewardClaims.generatedCouponId))
        .where(eq(rewardClaims.profileId, session.id))
        .orderBy(desc(rewardClaims.createdAt)),
      db
        .select({
          id: orders.id,
          orderNumber: orders.orderNumber,
          grandTotal: orders.grandTotal,
          orderStatus: orders.orderStatus,
          createdAt: orders.createdAt,
        })
        .from(orders)
        .where(
          and(
            eq(orders.profileId, session.id),
            ne(orders.orderStatus, "cancelled"),
            ne(orders.orderStatus, "returned"),
          ),
        )
        .orderBy(desc(orders.createdAt))
        .limit(30),
      db
        .select({
          id: coupons.id,
          couponCode: coupons.couponCode,
          title: coupons.title,
          campaignKey: coupons.campaignKey,
          discountType: coupons.discountType,
          discountValue: coupons.discountValue,
          minimumOrderAmount: coupons.minimumOrderAmount,
          expiryDate: coupons.expiryDate,
          usedCount: coupons.usedCount,
          usageLimit: coupons.usageLimit,
          status: coupons.status,
          isProductCredit: coupons.isProductCredit,
        })
        .from(coupons)
        .where(
          phone10
            ? or(eq(coupons.assignedProfileId, session.id), eq(coupons.assignedPhone, phone10))
            : eq(coupons.assignedProfileId, session.id),
        )
        .orderBy(desc(coupons.createdAt)),
    ]);

    return ok({
      claims: claims.map(({ claim, couponCode, couponExpiry, couponUsedCount, couponUsageLimit, discountValue }) => ({
        ...claim,
        couponCode: couponCode ?? null,
        couponExpiry: couponExpiry ?? null,
        couponUsedCount: couponUsedCount ?? 0,
        couponUsageLimit: couponUsageLimit ?? 1,
        discountValue: discountValue ?? null,
      })),
      orders: userOrders,
      coupons: userCoupons,
    });
  });
}

/** POST /api/v1/rewards — submit an Instagram or WhatsApp Status reward claim tied to an existing order. */
export async function POST(request: Request) {
  return handle(async () => {
    const session = await requireUser();
    const payload = await parseBody(request, rewardClaimCreateSchema);

    const identifier = payload.orderIdentifier.trim();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(identifier);

    const [order] = await db
      .select()
      .from(orders)
      .where(
        and(
          eq(orders.profileId, session.id),
          isUuid ? eq(orders.id, identifier) : eq(orders.orderNumber, identifier.toUpperCase()),
        ),
      )
      .limit(1);

    if (!order) {
      throw new ApiError(
        "Order ID not found under your account. Please select a valid VeggieFlick order.",
        404,
        "ORDER_NOT_FOUND",
      );
    }

    if (order.orderStatus === "cancelled" || order.orderStatus === "returned") {
      throw new ApiError(
        "Cancelled or returned orders are not eligible for promotional rewards.",
        400,
        "ORDER_NOT_ELIGIBLE",
      );
    }

    // Duplicate prevention: one claim per (orderId, claimType)
    const [existing] = await db
      .select({ id: rewardClaims.id, status: rewardClaims.status })
      .from(rewardClaims)
      .where(and(eq(rewardClaims.orderId, order.id), eq(rewardClaims.claimType, payload.claimType)))
      .limit(1);

    if (existing) {
      throw new ApiError(
        `A ${payload.claimType === "instagram" ? "Instagram" : "WhatsApp Status"} reward claim for order ${order.orderNumber} has already been submitted (status: ${existing.status}).`,
        409,
        "DUPLICATE_CLAIM",
      );
    }

    const [row] = await db
      .insert(rewardClaims)
      .values({
        profileId: session.id,
        orderId: order.id,
        orderNumber: order.orderNumber,
        claimType: payload.claimType,
        customerName: payload.customerName,
        customerPhone: normalizePhone10(payload.customerPhone),
        instagramPostUrl: payload.claimType === "instagram" ? payload.instagramPostUrl ?? null : null,
        screenshotUrl: payload.claimType === "whatsapp" ? payload.screenshotUrl ?? null : null,
        status: "pending",
      })
      .returning();

    return created(row);
  });
}
