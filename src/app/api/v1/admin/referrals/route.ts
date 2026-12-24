import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { coupons, profiles, promotionalOffers, referrals } from "@/db/schema";
import { ApiError, handle, ok, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import {
  buildRewardWhatsAppMessage,
  generateUniqueCouponCodeChecked,
  normalizePhone10,
} from "@/lib/services/offers";
import { toNumber } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** GET /api/v1/admin/referrals — list all referrals with fraud flags and issued reward coupons. */
export async function GET() {
  return handle(async () => {
    await requirePermission("coupons.*");
    const rows = await db
      .select({
        referral: referrals,
        couponCode: coupons.couponCode,
        couponUsedCount: coupons.usedCount,
        couponExpiry: coupons.expiryDate,
      })
      .from(referrals)
      .leftJoin(coupons, eq(coupons.id, referrals.rewardCouponId))
      .orderBy(desc(referrals.createdAt));

    const allProfiles = await db
      .select({ id: profiles.id, fullName: profiles.fullName, phone: profiles.phone })
      .from(profiles);
    const pMap = new Map(allProfiles.map((p) => [p.id, p]));

    return ok(
      rows.map((r) => {
        const referrer = pMap.get(r.referral.referrerId);
        const referred = r.referral.referredId ? pMap.get(r.referral.referredId) : undefined;
        const wa =
          r.couponCode && referrer?.phone
            ? buildRewardWhatsAppMessage({
                type: "referral",
                code: r.couponCode,
                phone: referrer.phone,
                amount: toNumber(r.referral.rewardAmount) || 50,
              })
            : null;
        return {
          ...r.referral,
          referrerName: referrer?.fullName ?? "Unknown",
          referrerPhone: referrer?.phone ?? "",
          referredName: referred?.fullName ?? "Pending Signup",
          referredPhone: referred?.phone ?? "",
          couponCode: r.couponCode,
          couponUsedCount: r.couponUsedCount ?? 0,
          couponExpiry: r.couponExpiry,
          whatsappUrl: wa?.whatsappWebUrl ?? null,
        };
      }),
    );
  });
}

const patchSchema = z.object({
  id: z.string().trim().uuid(),
  action: z.enum(["issue_reward", "flag", "reject"]),
  fraudFlag: z.string().trim().max(300).optional(),
});

export async function PATCH(request: Request) {
  return handle(async () => {
    await requirePermission("coupons.*");
    const { id, action, fraudFlag } = await parseBody(request, patchSchema);

    const [ref] = await db.select().from(referrals).where(eq(referrals.id, id)).limit(1);
    if (!ref) throw new ApiError("Referral record not found", 404, "NOT_FOUND");

    if (action === "flag") {
      const [updated] = await db
        .update(referrals)
        .set({ rewardStatus: "flagged", fraudFlag: fraudFlag || "Flagged by admin for review" })
        .where(eq(referrals.id, id))
        .returning();
      return ok(updated);
    }

    if (action === "reject") {
      const [updated] = await db
        .update(referrals)
        .set({ rewardStatus: "rejected", fraudFlag: fraudFlag || "Rejected by admin" })
        .where(eq(referrals.id, id))
        .returning();
      return ok(updated);
    }

    if (ref.rewardCouponId) {
      throw new ApiError("Reward coupon already issued for this referral", 409, "ALREADY_REWARDED");
    }

    const [referrer] = await db
      .select({ id: profiles.id, phone: profiles.phone })
      .from(profiles)
      .where(eq(profiles.id, ref.referrerId))
      .limit(1);
    if (!referrer) throw new ApiError("Referrer profile not found", 404, "NOT_FOUND");

    const [offer] = await db
      .select()
      .from(promotionalOffers)
      .where(eq(promotionalOffers.key, "referral"))
      .limit(1);
    const amount = offer ? toNumber(offer.discountValue) || 50 : toNumber(ref.rewardAmount) || 50;
    const minOrder = offer ? toNumber(offer.minOrderAmount) : 199;
    const expiryDays = offer?.expiryDays ?? 60;
    const code = await generateUniqueCouponCodeChecked("VF-REF");

    const [coupon] = await db
      .insert(coupons)
      .values({
        couponCode: code,
        title: `Referral Reward — ₹${amount} OFF`,
        description: `Approved referral reward for ${ref.referralCode}.`,
        discountType: "fixed_amount",
        discountValue: amount.toFixed(2),
        minimumOrderAmount: minOrder.toFixed(2),
        maximumDiscount: amount.toFixed(2),
        usageLimit: 1,
        perUserLimit: 1,
        expiryDate: new Date(Date.now() + expiryDays * 24 * 60 * 60 * 1000),
        status: "active",
        campaignKey: "referral",
        offerId: offer?.id ?? null,
        assignedProfileId: referrer.id,
        assignedPhone: normalizePhone10(referrer.phone),
      })
      .returning();

    const [updated] = await db
      .update(referrals)
      .set({
        rewardStatus: "rewarded",
        rewardCouponId: coupon.id,
        rewardAmount: amount.toFixed(2),
        fraudFlag: null,
        completedAt: new Date(),
      })
      .where(eq(referrals.id, id))
      .returning();

    return ok({ ...updated, coupon });
  });
}
