import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs, coupons, notifications, orders, profiles, promotionalOffers, rewardClaims } from "@/db/schema";
import { ApiError, handle, ok, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import {
  buildRewardWhatsAppMessage,
  generateUniqueCouponCodeChecked,
  normalizePhone10,
  trySendOfficialWhatsAppCloudApi,
} from "@/lib/services/offers";
import { adminRewardActionSchema } from "@/lib/validation";
import { toNumber } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** GET /api/v1/admin/rewards?type=instagram|whatsapp&status=... */
export async function GET(request: Request) {
  return handle(async () => {
    await requirePermission("coupons.*");
    const url = new URL(request.url);
    const type = url.searchParams.get("type");
    const status = url.searchParams.get("status");

    const filters = [];
    if (type === "instagram" || type === "whatsapp") {
      filters.push(eq(rewardClaims.claimType, type));
    }
    if (status) {
      filters.push(eq(rewardClaims.status, status as any));
    }

    const rows = await db
      .select({
        claim: rewardClaims,
        orderTotal: orders.grandTotal,
        orderStatus: orders.orderStatus,
        orderPaymentStatus: orders.paymentStatus,
        orderCreatedAt: orders.createdAt,
        profileName: profiles.fullName,
        profilePhone: profiles.phone,
        profileEmail: profiles.email,
        couponCode: coupons.couponCode,
        couponStatus: coupons.status,
        couponExpiry: coupons.expiryDate,
        couponUsedCount: coupons.usedCount,
        couponUsageLimit: coupons.usageLimit,
        couponSentAt: coupons.sentAt,
        couponDiscountValue: coupons.discountValue,
      })
      .from(rewardClaims)
      .leftJoin(orders, eq(orders.id, rewardClaims.orderId))
      .leftJoin(profiles, eq(profiles.id, rewardClaims.profileId))
      .leftJoin(coupons, eq(coupons.id, rewardClaims.generatedCouponId))
      .where(filters.length > 0 ? and(...filters) : undefined)
      .orderBy(desc(rewardClaims.createdAt));

    return ok(
      rows.map((r) => {
        const amount = r.couponDiscountValue
          ? toNumber(r.couponDiscountValue)
          : r.claim.claimType === "instagram"
            ? 500
            : 100;
        const wa = r.couponCode
          ? buildRewardWhatsAppMessage({
              type: r.claim.claimType,
              code: r.couponCode,
              phone: r.claim.customerPhone || r.profilePhone || "",
              amount,
            })
          : null;
        return {
          ...r.claim,
          orderTotal: r.orderTotal,
          orderStatus: r.orderStatus,
          orderPaymentStatus: r.orderPaymentStatus,
          orderCreatedAt: r.orderCreatedAt,
          profileName: r.profileName,
          profilePhone: r.profilePhone,
          profileEmail: r.profileEmail,
          couponCode: r.couponCode,
          couponStatus: r.couponStatus,
          couponExpiry: r.couponExpiry,
          couponUsedCount: r.couponUsedCount ?? 0,
          couponUsageLimit: r.couponUsageLimit ?? 1,
          couponSentAt: r.couponSentAt,
          couponDiscountValue: r.couponDiscountValue,
          whatsappMessage: wa?.messageText ?? null,
          whatsappUrl: wa?.whatsappWebUrl ?? null,
        };
      }),
    );
  });
}

/** PATCH /api/v1/admin/rewards — approve, reject, generate unique coupon, mark sent, or send via official WhatsApp API. */
export async function PATCH(request: Request) {
  return handle(async () => {
    const session = await requirePermission("coupons.*");
    const payload = await parseBody(request, adminRewardActionSchema);

    const [claim] = await db
      .select()
      .from(rewardClaims)
      .where(eq(rewardClaims.id, payload.id))
      .limit(1);
    if (!claim) throw new ApiError("Reward claim not found", 404, "CLAIM_NOT_FOUND");

    const offerKey = claim.claimType === "instagram" ? "instagram_reward" : "whatsapp_reward";
    const [offer] = await db
      .select()
      .from(promotionalOffers)
      .where(eq(promotionalOffers.key, offerKey))
      .limit(1);

    const actorUuid = /^[0-9a-f-]{36}$/i.test(session.id) ? session.id : null;

    if (payload.action === "reject") {
      if (!payload.rejectionReason?.trim()) {
        throw new ApiError("Please enter a rejection reason", 400, "REASON_REQUIRED");
      }
      const [updated] = await db
        .update(rewardClaims)
        .set({
          status: "rejected",
          rejectionReason: payload.rejectionReason.trim(),
          adminNotes: payload.adminNotes ?? claim.adminNotes,
          reviewedBy: actorUuid,
          reviewedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(rewardClaims.id, claim.id))
        .returning();

      await db
        .insert(notifications)
        .values({
          profileId: claim.profileId,
          title: `${claim.claimType === "instagram" ? "Instagram" : "WhatsApp Status"} Reward Update`,
          message: `Your claim for order ${claim.orderNumber} was not approved. Reason: ${payload.rejectionReason.trim()}`,
          notificationType: "offer",
        })
        .catch(() => undefined);

      await db
        .insert(auditLogs)
        .values({
          actorId: actorUuid,
          action: "reward.reject",
          entity: "reward_claim",
          entityId: claim.id,
          metadata: { claimType: claim.claimType, reason: payload.rejectionReason },
        })
        .catch(() => undefined);

      return ok(updated);
    }

    if (payload.action === "approve" || payload.action === "generate_coupon") {
      let couponRow: typeof coupons.$inferSelect | null = null;
      if (claim.generatedCouponId) {
        const [existing] = await db
          .select()
          .from(coupons)
          .where(eq(coupons.id, claim.generatedCouponId))
          .limit(1);
        couponRow = existing ?? null;
      }

      if (!couponRow) {
        const prefix = claim.claimType === "instagram" ? "VF-IG" : "VF-WA";
        const code = await generateUniqueCouponCodeChecked(prefix);
        const defaultAmt = claim.claimType === "instagram" ? 500 : 100;
        const discountValue =
          payload.discountValue ?? (offer ? toNumber(offer.discountValue) || defaultAmt : defaultAmt);
        const minOrder =
          payload.minOrderAmount ??
          (offer ? toNumber(offer.minOrderAmount) : claim.claimType === "instagram" ? 0 : 299);
        const expiryDays = payload.expiryDays ?? offer?.expiryDays ?? 30;
        const expiryDate = new Date(Date.now() + expiryDays * 24 * 60 * 60 * 1000);

        const [createdCoupon] = await db
          .insert(coupons)
          .values({
            couponCode: code,
            title:
              claim.claimType === "instagram"
                ? `Instagram Reward — ₹${discountValue} Product Credit`
                : `WhatsApp Status Reward — ₹${discountValue} OFF`,
            description:
              claim.claimType === "instagram"
                ? `Customer-specific ₹${discountValue} VeggieFlick product credit (not cash) for order ${claim.orderNumber}.`
                : `Customer-specific single-use ₹${discountValue} OFF coupon for WhatsApp Status share (order ${claim.orderNumber}).`,
            discountType: "fixed_amount",
            discountValue: discountValue.toFixed(2),
            minimumOrderAmount: minOrder.toFixed(2),
            maximumDiscount: discountValue.toFixed(2),
            usageLimit: 1,
            perUserLimit: 1,
            expiryDate,
            status: "active",
            campaignKey: offerKey,
            offerId: offer?.id ?? null,
            assignedProfileId: claim.profileId,
            assignedPhone: normalizePhone10(claim.customerPhone),
            isProductCredit: claim.claimType === "instagram",
            createdBy: actorUuid,
          })
          .returning();
        couponRow = createdCoupon;
      }

      const [updated] = await db
        .update(rewardClaims)
        .set({
          status: "coupon_generated",
          generatedCouponId: couponRow.id,
          rejectionReason: null,
          adminNotes: payload.adminNotes ?? claim.adminNotes,
          reviewedBy: actorUuid,
          reviewedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(rewardClaims.id, claim.id))
        .returning();

      const wa = buildRewardWhatsAppMessage({
        type: claim.claimType,
        code: couponRow.couponCode,
        phone: claim.customerPhone,
        amount: toNumber(couponRow.discountValue),
      });

      await db
        .insert(notifications)
        .values({
          profileId: claim.profileId,
          title:
            claim.claimType === "instagram"
              ? "Instagram Reward Approved! 🎉"
              : "WhatsApp Status Reward Approved! 🎉",
          message: wa.messageText,
          notificationType: "offer",
        })
        .catch(() => undefined);

      await db
        .insert(auditLogs)
        .values({
          actorId: actorUuid,
          action: "reward.approve_and_generate",
          entity: "reward_claim",
          entityId: claim.id,
          metadata: { claimType: claim.claimType, code: couponRow.couponCode },
        })
        .catch(() => undefined);

      return ok({ ...updated, coupon: couponRow, whatsappMessage: wa.messageText, whatsappUrl: wa.whatsappWebUrl });
    }

    if (payload.action === "mark_sent" || payload.action === "send_whatsapp_api") {
      if (!claim.generatedCouponId) {
        throw new ApiError("Generate a coupon first before marking it as sent", 400, "NO_COUPON");
      }
      const [couponRow] = await db
        .select()
        .from(coupons)
        .where(eq(coupons.id, claim.generatedCouponId))
        .limit(1);
      if (!couponRow) throw new ApiError("Generated coupon not found", 404, "COUPON_NOT_FOUND");

      const wa = buildRewardWhatsAppMessage({
        type: claim.claimType,
        code: couponRow.couponCode,
        phone: claim.customerPhone,
        amount: toNumber(couponRow.discountValue),
      });

      let channel = "whatsapp_manual";
      if (payload.action === "send_whatsapp_api") {
        const res = await trySendOfficialWhatsAppCloudApi({
          phone: claim.customerPhone,
          messageText: wa.messageText,
        });
        if (!res.sent) {
          throw new ApiError(res.reason || "Official WhatsApp API send failed", 400, "WA_API_NOT_CONFIGURED");
        }
        channel = "whatsapp_cloud_api";
      }

      const now = new Date();
      await db
        .update(coupons)
        .set({ sentAt: now, sentChannel: channel, updatedAt: now })
        .where(eq(coupons.id, couponRow.id));

      const [updated] = await db
        .update(rewardClaims)
        .set({ status: "coupon_sent", sentAt: now, updatedAt: now })
        .where(eq(rewardClaims.id, claim.id))
        .returning();

      return ok({ ...updated, coupon: couponRow, whatsappMessage: wa.messageText, whatsappUrl: wa.whatsappWebUrl });
    }

    if (payload.action === "mark_expired") {
      const [updated] = await db
        .update(rewardClaims)
        .set({ status: "expired", updatedAt: new Date() })
        .where(eq(rewardClaims.id, claim.id))
        .returning();
      if (claim.generatedCouponId) {
        await db
          .update(coupons)
          .set({ status: "inactive", updatedAt: new Date() })
          .where(eq(coupons.id, claim.generatedCouponId));
      }
      return ok(updated);
    }

    throw new ApiError("Unsupported reward action", 400, "BAD_ACTION");
  });
}
