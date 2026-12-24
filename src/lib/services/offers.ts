import { randomBytes } from "node:crypto";
import { and, count, desc, eq, inArray, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  couponRedemptions,
  coupons,
  orders,
  products,
  productVariants,
  profiles,
  promotionalOffers,
  referrals,
  rewardClaims,
  type CouponRules,
  type OfferConfig,
} from "@/db/schema";
import { ApiError } from "@/lib/api";
import { round2, toNumber } from "@/lib/utils";
import { FREE_DELIVERY_MIN_ORDER } from "@/lib/delivery-slabs";

const ALPHANUM = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // excludes confusing 0/O/1/I

export function formatDDMM(date = new Date()): string {
  const ist = new Date(date.getTime() + 5.5 * 60 * 60 * 1000);
  const dd = String(ist.getUTCDate()).padStart(2, "0");
  const mm = String(ist.getUTCMonth() + 1).padStart(2, "0");
  return `${dd}${mm}`;
}

export function generateUniqueCouponCode(prefix: string, date = new Date()): string {
  const cleanPrefix = prefix.toUpperCase().replace(/[^A-Z0-9-]/g, "").replace(/-+$/, "");
  const bytes = randomBytes(4);
  let suffix = "";
  for (let i = 0; i < 4; i += 1) {
    suffix += ALPHANUM[bytes[i] % ALPHANUM.length];
  }
  return `${cleanPrefix}-${formatDDMM(date)}-${suffix}`;
}

export async function generateUniqueCouponCodeChecked(prefix: string): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const candidate = generateUniqueCouponCode(prefix);
    const [existing] = await db
      .select({ id: coupons.id })
      .from(coupons)
      .where(eq(coupons.couponCode, candidate))
      .limit(1);
    if (!existing) return candidate;
  }
  return `${prefix.toUpperCase()}-${formatDDMM()}-${randomBytes(3).toString("hex").toUpperCase()}`;
}

export function normalizePhone10(raw?: string | null): string {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

export function formatWhatsAppPhone(raw: string): string {
  const digits = normalizePhone10(raw);
  return digits.length === 10 ? `91${digits}` : raw.replace(/\D/g, "");
}

export function buildRewardWhatsAppMessage(params: {
  type: "instagram" | "whatsapp" | "referral";
  code: string;
  phone: string;
  amount?: number;
}): { messageText: string; whatsappWebUrl: string } {
  let messageText = "";
  if (params.type === "whatsapp") {
    const amt = params.amount ?? 100;
    messageText =
      `Congratulations! Your VeggieFlick WhatsApp Status Reward has been approved.\n` +
      `Your ₹${amt} OFF coupon code: ${params.code}\n` +
      `Use this code at checkout.\n` +
      `www.veggieflick.com`;
  } else if (params.type === "instagram") {
    const amt = params.amount ?? 500;
    messageText =
      `Congratulations! Your Instagram Reward has been approved.\n` +
      `You have received ₹${amt} worth of VeggieFlick products.\n` +
      `Your reward code: ${params.code}\n` +
      `www.veggieflick.com`;
  } else {
    const amt = params.amount ?? 50;
    messageText =
      `Congratulations! Your VeggieFlick Referral Reward has been unlocked.\n` +
      `Your ₹${amt} OFF coupon code: ${params.code}\n` +
      `Use this code at checkout.\n` +
      `www.veggieflick.com`;
  }
  const waPhone = formatWhatsAppPhone(params.phone);
  const whatsappWebUrl = `https://wa.me/${waPhone}?text=${encodeURIComponent(messageText)}`;
  return { messageText, whatsappWebUrl };
}

/**
 * Optional official Meta WhatsApp Cloud API dispatch (only active if credentials exist in env).
 * Never uses unapproved third-party automation.
 */
export async function trySendOfficialWhatsAppCloudApi(params: {
  phone: string;
  messageText: string;
}): Promise<{ sent: boolean; reason?: string }> {
  const token = process.env.WHATSAPP_CLOUD_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneNumberId) {
    return { sent: false, reason: "Official WhatsApp Business API credentials not configured" };
  }
  try {
    const res = await fetch(`https://graph.facebook.com/v20.0/${phoneNumberId}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: formatWhatsAppPhone(params.phone),
        type: "text",
        text: { preview_url: false, body: params.messageText },
      }),
    });
    if (!res.ok) {
      return { sent: false, reason: `WhatsApp API responded with HTTP ${res.status}` };
    }
    return { sent: true };
  } catch (err) {
    return { sent: false, reason: (err as Error).message };
  }
}

export async function getActiveOfferByKey(key: string) {
  try {
    const [row] = await db
      .select()
      .from(promotionalOffers)
      .where(and(eq(promotionalOffers.key, key), eq(promotionalOffers.isActive, true)))
      .limit(1);
    if (!row) return null;
    if (row.startsAt && row.startsAt.getTime() > Date.now()) return null;
    if (row.expiresAt && row.expiresAt.getTime() < Date.now()) return null;
    return row;
  } catch {
    return null;
  }
}

/** Returns admin-configured Free Delivery threshold (₹599 by default when Offer 4 is active, 0 if disabled). */
export async function getFreeDeliveryThreshold(): Promise<number> {
  try {
    const [row] = await db
      .select()
      .from(promotionalOffers)
      .where(eq(promotionalOffers.key, "free_delivery"))
      .limit(1);
    if (!row) return FREE_DELIVERY_MIN_ORDER;
    if (!row.isActive || !row.isAutoApply) return 0;
    if (row.startsAt && row.startsAt.getTime() > Date.now()) return 0;
    if (row.expiresAt && row.expiresAt.getTime() < Date.now()) return 0;
    const cfg = (row.configJson ?? {}) as OfferConfig;
    const threshold = Number(cfg.freeDeliveryThreshold ?? row.minOrderAmount ?? FREE_DELIVERY_MIN_ORDER);
    return Number.isFinite(threshold) && threshold > 0 ? round2(threshold) : 0;
  } catch {
    return FREE_DELIVERY_MIN_ORDER;
  }
}

export type EligibleFreeGift = {
  offerId: string;
  title: string;
  productId: string;
  variantId: string;
  productName: string;
  variantName: string;
  minOrderAmount: number;
};

/** Returns complimentary mini product when Offer 8 is active and basket qualifies. */
export async function getEligibleFreeMiniProduct(
  subtotal: number,
  cartProductIds: string[],
): Promise<EligibleFreeGift | null> {
  try {
    const offer = await getActiveOfferByKey("free_mini_product");
    if (!offer || !offer.isAutoApply) return null;
    const minOrder = toNumber(offer.minOrderAmount);
    if (subtotal < minOrder) return null;

    const cfg = (offer.configJson ?? {}) as OfferConfig & { eligibleProductIds?: string[] };
    if (Array.isArray(cfg.eligibleProductIds) && cfg.eligibleProductIds.length > 0) {
      const hasMatch = cartProductIds.some((id) => cfg.eligibleProductIds!.includes(id));
      if (!hasMatch) return null;
    }

    if (!cfg.freeProductId) return null;

    const [prod] = await db
      .select({
        productId: products.id,
        productName: products.name,
        variantId: productVariants.id,
        variantName: productVariants.variantName,
      })
      .from(products)
      .innerJoin(productVariants, eq(productVariants.productId, products.id))
      .where(
        cfg.freeVariantId
          ? and(eq(products.id, cfg.freeProductId), eq(productVariants.id, cfg.freeVariantId))
          : and(eq(products.id, cfg.freeProductId), eq(productVariants.status, "active")),
      )
      .orderBy(desc(productVariants.isDefault))
      .limit(1);

    if (!prod) return null;
    return {
      offerId: offer.id,
      title: offer.title,
      productId: prod.productId,
      variantId: prod.variantId,
      productName: prod.productName,
      variantName: prod.variantName,
      minOrderAmount: minOrder,
    };
  } catch {
    return null;
  }
}

export async function countSuccessfulOrders(profileId: string, client: any = db): Promise<number> {
  if (!profileId || !/^[0-9a-f-]{36}$/i.test(profileId)) return 0;
  try {
    const [row] = await client
      .select({ value: count() })
      .from(orders)
      .where(
        and(
          eq(orders.profileId, profileId),
          ne(orders.orderStatus, "cancelled"),
          ne(orders.orderStatus, "returned"),
        ),
      );
    return Number(row?.value ?? 0);
  } catch {
    return 0;
  }
}

export async function countCouponRedemptionsByUser(
  couponId: string,
  profileId: string,
  client: any = db,
): Promise<number> {
  if (!profileId || !/^[0-9a-f-]{36}$/i.test(profileId)) return 0;
  try {
    const [row] = await client
      .select({ value: count() })
      .from(couponRedemptions)
      .where(and(eq(couponRedemptions.couponId, couponId), eq(couponRedemptions.profileId, profileId)));
    const ledgerCount = Number(row?.value ?? 0);
    if (ledgerCount > 0) return ledgerCount;

    // Also count legacy orders referencing couponId directly
    const [orderRow] = await client
      .select({ value: count() })
      .from(orders)
      .where(
        and(
          eq(orders.couponId, couponId),
          eq(orders.profileId, profileId),
          ne(orders.orderStatus, "cancelled"),
        ),
      );
    return Number(orderRow?.value ?? 0);
  } catch {
    return 0;
  }
}

export type CartItemRef = {
  productId: string;
  quantity: number;
};

/**
 * Full strict backend eligibility validator for all 8 offers & dynamic reward coupons.
 * Preserves previously issued customer coupons until expiry or redemption.
 */
export async function validateCouponStrict(params: {
  code: string;
  subtotal: number;
  profileId?: string | null;
  phone?: string | null;
  items?: CartItemRef[];
  client?: any;
}) {
  const client = params.client ?? db;
  const upperCode = params.code.trim().toUpperCase();

  const [coupon] = await client
    .select()
    .from(coupons)
    .where(and(eq(coupons.couponCode, upperCode), eq(coupons.status, "active")))
    .limit(1);

  if (!coupon) throw new ApiError("This coupon code is not valid or has been disabled", 404, "COUPON_NOT_FOUND");
  if (coupon.expiryDate.getTime() < Date.now()) {
    throw new ApiError(`Coupon ${upperCode} has expired`, 400, "COUPON_EXPIRED");
  }
  if (coupon.usedCount >= coupon.usageLimit) {
    throw new ApiError(`Coupon ${upperCode} has reached its usage limit`, 400, "COUPON_EXHAUSTED");
  }

  // If tied to a master promotional_offer, ensure the campaign is active (customer-specific issued coupons stay valid!)
  const isPersonalReward = Boolean(coupon.assignedProfileId || coupon.assignedPhone);
  let offer: typeof promotionalOffers.$inferSelect | null = null;
  if (coupon.offerId) {
    const [o] = await client
      .select()
      .from(promotionalOffers)
      .where(eq(promotionalOffers.id, coupon.offerId))
      .limit(1);
    offer = o ?? null;
    if (offer && !isPersonalReward) {
      if (!offer.isActive) {
        throw new ApiError(`Offer "${offer.title}" is currently paused`, 400, "OFFER_INACTIVE");
      }
      if (offer.startsAt && offer.startsAt.getTime() > Date.now()) {
        throw new ApiError(`Offer "${offer.title}" has not started yet`, 400, "OFFER_NOT_STARTED");
      }
      if (offer.expiresAt && offer.expiresAt.getTime() < Date.now()) {
        throw new ApiError(`Offer "${offer.title}" has expired`, 400, "OFFER_EXPIRED");
      }
    }
  }

  // Customer-specific assignment lock
  if (coupon.assignedProfileId) {
    if (!params.profileId || params.profileId !== coupon.assignedProfileId) {
      throw new ApiError(
        `Coupon ${upperCode} is assigned to another customer account`,
        403,
        "COUPON_UNAUTHORIZED",
      );
    }
  } else if (coupon.assignedPhone) {
    const expected = normalizePhone10(coupon.assignedPhone);
    const actual = normalizePhone10(params.phone);
    if (!actual || actual !== expected) {
      throw new ApiError(
        `Coupon ${upperCode} is locked to the registered mobile number that earned it`,
        403,
        "COUPON_UNAUTHORIZED",
      );
    }
  }

  // Per-user usage limit check
  if (params.profileId && coupon.perUserLimit > 0) {
    const userUses = await countCouponRedemptionsByUser(coupon.id, params.profileId, client);
    if (userUses >= coupon.perUserLimit) {
      throw new ApiError(
        `You have already used coupon ${upperCode} the maximum allowed time(s)`,
        400,
        "COUPON_ALREADY_USED",
      );
    }
  }

  // Minimum order amount check
  const minOrder = toNumber(coupon.minimumOrderAmount);
  if (params.subtotal < minOrder) {
    throw new ApiError(
      `Add items worth ₹${Math.ceil(minOrder - params.subtotal)} more to use ${upperCode}`,
      400,
      "COUPON_MIN_ORDER",
    );
  }

  // Merge rules from coupon.rulesJson & parent offer configJson
  const rules: CouponRules = {
    ...((offer?.configJson as CouponRules | undefined) ?? {}),
    ...(coupon.rulesJson ?? {}),
  };

  // First order only (Offer 1: FRESH50)
  if (rules.firstOrderOnly || coupon.campaignKey === "first_order") {
    if (!params.profileId) {
      throw new ApiError("Please sign in to apply this first-order coupon", 401, "LOGIN_REQUIRED");
    }
    const orderCount = await countSuccessfulOrders(params.profileId, client);
    if (orderCount > 0) {
      throw new ApiError(`${upperCode} is valid for first-time customers only`, 400, "NOT_FIRST_ORDER");
    }
  }

  // Second order only (Offer 5: COMEBACK30)
  if (rules.secondOrderOnly || coupon.campaignKey === "second_order") {
    if (!params.profileId) {
      throw new ApiError("Please sign in to apply this second-order coupon", 401, "LOGIN_REQUIRED");
    }
    const orderCount = await countSuccessfulOrders(params.profileId, client);
    if (orderCount !== 1) {
      throw new ApiError(
        orderCount === 0
          ? `${upperCode} unlocks on your 2nd order — try FRESH50 for your first order!`
          : `${upperCode} is valid for your 2nd order only`,
        400,
        "NOT_SECOND_ORDER",
      );
    }
  }

  // Combo kit eligibility (Offer 6: COMBO40)
  const requiredComboQty = Number(rules.requiredComboQty ?? 0);
  if (requiredComboQty > 0 || coupon.campaignKey === "combo") {
    const needed = requiredComboQty > 0 ? requiredComboQty : 2;
    const eligibleIds = Array.isArray(rules.eligibleComboIds) ? rules.eligibleComboIds : [];
    const cartItems = params.items ?? [];

    let comboQty = 0;
    if (eligibleIds.length > 0) {
      comboQty = cartItems
        .filter((i) => eligibleIds.includes(i.productId))
        .reduce((sum, i) => sum + i.quantity, 0);
    } else if (cartItems.length > 0) {
      const pIds = Array.from(new Set(cartItems.map((i) => i.productId))).filter((id) =>
        /^[0-9a-f-]{36}$/i.test(id),
      );
      if (pIds.length > 0) {
        const res = await client.execute(
          sql`SELECT p.id FROM products p JOIN categories c ON c.id = p.category_id
              WHERE c.slug = 'combos' AND p.id = ANY(${pIds}::uuid[])`,
        );
        const comboSet = new Set(((res as any).rows ?? []).map((r: any) => r.id));
        comboQty = cartItems
          .filter((i) => comboSet.has(i.productId))
          .reduce((sum, i) => sum + i.quantity, 0);
      }
    }

    if (comboQty < needed) {
      throw new ApiError(
        `Add ${needed - comboQty} more eligible combo kit(s) to use ${upperCode}`,
        400,
        "COMBO_NOT_ELIGIBLE",
      );
    }
  }

  return coupon;
}

/** Records redemption atomically, updates coupon usedCount & marks reward_claims as redeemed. */
export async function recordCouponRedemption(params: {
  tx: any;
  coupon: typeof coupons.$inferSelect;
  orderId: string;
  profileId: string;
  discountAmount: number;
  orderSubtotal: number;
  orderTotal: number;
}) {
  const { tx, coupon } = params;
  await tx
    .insert(couponRedemptions)
    .values({
      couponId: coupon.id,
      offerId: coupon.offerId ?? null,
      profileId: params.profileId,
      orderId: params.orderId,
      couponCode: coupon.couponCode,
      campaignKey: coupon.campaignKey ?? null,
      discountAmount: String(round2(params.discountAmount)),
      orderSubtotal: String(round2(params.orderSubtotal)),
      orderTotal: String(round2(params.orderTotal)),
    })
    .onConflictDoNothing();

  await tx
    .update(coupons)
    .set({ usedCount: sql`${coupons.usedCount} + 1`, updatedAt: new Date() })
    .where(eq(coupons.id, coupon.id));

  // If this coupon was generated from an Instagram/WhatsApp reward claim, mark claim redeemed!
  await tx
    .update(rewardClaims)
    .set({ status: "redeemed", updatedAt: new Date() })
    .where(eq(rewardClaims.generatedCouponId, coupon.id));
}

/**
 * Referral reward handler with fraud prevention (Offer 7 — ₹50 reward coupon).
 * Call after a referred customer completes a successful first order.
 */
export async function processReferralRewardForOrder(params: {
  referredProfileId: string;
  orderId: string;
  orderSubtotal: number;
}) {
  try {
    const [pendingRef] = await db
      .select()
      .from(referrals)
      .where(and(eq(referrals.referredId, params.referredProfileId), eq(referrals.rewardStatus, "pending")))
      .limit(1);
    if (!pendingRef) return null;

    // Only trigger on the referred customer's first non-cancelled order
    const orderCount = await countSuccessfulOrders(params.referredProfileId);
    if (orderCount !== 1) return null;

    const offer = await getActiveOfferByKey("referral");
    const cfg = (offer?.configJson ?? {}) as OfferConfig;
    const rewardAmount = offer ? toNumber(offer.discountValue) || 50 : toNumber(pendingRef.rewardAmount) || 50;
    const minOrder = Number(cfg.referralMinOrder ?? offer?.minOrderAmount ?? 199);

    // Fraud checks: self-referral or duplicate phone
    const [referrer] = await db
      .select({ id: profiles.id, phone: profiles.phone })
      .from(profiles)
      .where(eq(profiles.id, pendingRef.referrerId))
      .limit(1);
    const [referred] = await db
      .select({ id: profiles.id, phone: profiles.phone })
      .from(profiles)
      .where(eq(profiles.id, params.referredProfileId))
      .limit(1);

    if (!referrer || !referred) return null;

    if (
      referrer.id === referred.id ||
      (normalizePhone10(referrer.phone) && normalizePhone10(referrer.phone) === normalizePhone10(referred.phone))
    ) {
      await db
        .update(referrals)
        .set({ rewardStatus: "flagged", fraudFlag: "Self-referral or matching phone number detected" })
        .where(eq(referrals.id, pendingRef.id));
      return null;
    }

    const code = await generateUniqueCouponCodeChecked("VF-REF");
    const expiryDays = offer?.expiryDays ?? 60;
    const [coupon] = await db
      .insert(coupons)
      .values({
        couponCode: code,
        title: `Referral Reward — ₹${rewardAmount} OFF`,
        description: `Earned by referring a friend on VeggieFlick.`,
        discountType: "fixed_amount",
        discountValue: rewardAmount.toFixed(2),
        minimumOrderAmount: minOrder.toFixed(2),
        maximumDiscount: rewardAmount.toFixed(2),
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

    await db
      .update(referrals)
      .set({
        referredOrderId: params.orderId,
        rewardAmount: rewardAmount.toFixed(2),
        rewardCouponId: coupon.id,
        rewardStatus: "rewarded",
        completedAt: new Date(),
      })
      .where(eq(referrals.id, pendingRef.id));

    return coupon;
  } catch (err) {
    console.warn("processReferralRewardForOrder warning:", err);
    return null;
  }
}

/**
 * Generates a fresh daily campaign code WITHOUT invalidating any older customer coupons.
 */
export async function generateDailyCampaignCoupon(params: {
  offerId: string;
  adminId?: string | null;
}) {
  const [offer] = await db
    .select()
    .from(promotionalOffers)
    .where(eq(promotionalOffers.id, params.offerId))
    .limit(1);
  if (!offer) throw new ApiError("Offer not found", 404, "OFFER_NOT_FOUND");

  const cfg = (offer.configJson ?? {}) as OfferConfig;
  const prefix = cfg.dailyCodePrefix || `VF-${offer.key.slice(0, 2).toUpperCase()}`;
  const code = await generateUniqueCouponCodeChecked(prefix);
  const expiresAt = new Date(Date.now() + (offer.expiryDays || 30) * 24 * 60 * 60 * 1000);

  const [coupon] = await db
    .insert(coupons)
    .values({
      couponCode: code,
      title: `${offer.title} (${formatDDMM()})`,
      description: offer.description,
      discountType: offer.discountType,
      discountValue: offer.discountValue,
      minimumOrderAmount: offer.minOrderAmount,
      maximumDiscount: offer.maxDiscount,
      usageLimit: offer.usageLimit,
      perUserLimit: offer.perUserLimit,
      expiryDate: expiresAt,
      status: "active",
      campaignKey: offer.key,
      offerId: offer.id,
      isProductCredit: offer.isProductCredit,
      createdBy: params.adminId && /^[0-9a-f-]{36}$/i.test(params.adminId) ? params.adminId : null,
      rulesJson: {
        firstOrderOnly: Boolean(cfg.firstOrderOnly),
        secondOrderOnly: Boolean(cfg.secondOrderOnly),
        requiredComboQty: cfg.requiredComboQty,
        eligibleComboIds: cfg.eligibleComboIds,
        dailyCodeDate: new Date().toISOString().slice(0, 10),
      },
    })
    .returning();

  return coupon;
}

/** Comprehensive live campaign & coupon reports for Admin → Offers & Coupons → Campaign Reports. */
export async function getOffersCampaignReport() {
  const [
    couponRows,
    claimRows,
    redemptionRows,
    referralRows,
  ] = await Promise.all([
    db.select().from(coupons).orderBy(desc(coupons.createdAt)),
    db.select().from(rewardClaims).orderBy(desc(rewardClaims.createdAt)),
    db
      .select({
        id: couponRedemptions.id,
        couponCode: couponRedemptions.couponCode,
        campaignKey: couponRedemptions.campaignKey,
        discountAmount: couponRedemptions.discountAmount,
        orderSubtotal: couponRedemptions.orderSubtotal,
        orderTotal: couponRedemptions.orderTotal,
        redeemedAt: couponRedemptions.redeemedAt,
        profileId: couponRedemptions.profileId,
        orderId: couponRedemptions.orderId,
        customerName: profiles.fullName,
        customerPhone: profiles.phone,
        orderNumber: orders.orderNumber,
      })
      .from(couponRedemptions)
      .leftJoin(profiles, eq(profiles.id, couponRedemptions.profileId))
      .leftJoin(orders, eq(orders.id, couponRedemptions.orderId))
      .orderBy(desc(couponRedemptions.redeemedAt))
      .limit(200),
    db.select().from(referrals).orderBy(desc(referrals.createdAt)),
  ]);

  const totalCouponsGenerated = couponRows.length;
  const totalCouponsSent = couponRows.filter((c) => Boolean(c.sentAt)).length;
  const totalCouponsRedeemed = redemptionRows.length || couponRows.reduce((s, c) => s + Number(c.usedCount || 0), 0);
  const pendingInstagramRequests = claimRows.filter((c) => c.claimType === "instagram" && c.status === "pending").length;
  const pendingWhatsAppRequests = claimRows.filter((c) => c.claimType === "whatsapp" && c.status === "pending").length;
  const totalDiscountAmount = round2(redemptionRows.reduce((s, r) => s + toNumber(r.discountAmount), 0));
  const totalCampaignRevenue = round2(redemptionRows.reduce((s, r) => s + toNumber(r.orderTotal), 0));

  // Campaign-wise breakdown
  const campaignMap = new Map<
    string,
    { campaignKey: string; couponsGenerated: number; couponsSent: number; redemptions: number; discountTotal: number; revenueTotal: number }
  >();
  for (const c of couponRows) {
    const k = c.campaignKey || "general";
    const entry = campaignMap.get(k) ?? {
      campaignKey: k,
      couponsGenerated: 0,
      couponsSent: 0,
      redemptions: 0,
      discountTotal: 0,
      revenueTotal: 0,
    };
    entry.couponsGenerated += 1;
    if (c.sentAt) entry.couponsSent += 1;
    campaignMap.set(k, entry);
  }
  for (const r of redemptionRows) {
    const k = r.campaignKey || "general";
    const entry = campaignMap.get(k) ?? {
      campaignKey: k,
      couponsGenerated: 0,
      couponsSent: 0,
      redemptions: 0,
      discountTotal: 0,
      revenueTotal: 0,
    };
    entry.redemptions += 1;
    entry.discountTotal = round2(entry.discountTotal + toNumber(r.discountAmount));
    entry.revenueTotal = round2(entry.revenueTotal + toNumber(r.orderTotal));
    campaignMap.set(k, entry);
  }

  // Customer-wise coupon history
  const customerMap = new Map<
    string,
    { profileId: string; customerName: string; customerPhone: string; redemptions: number; totalDiscount: number; totalSpent: number; codes: string[] }
  >();
  for (const r of redemptionRows) {
    const key = r.profileId || r.customerPhone || "guest";
    const existing = customerMap.get(key) ?? {
      profileId: r.profileId || "",
      customerName: r.customerName || "Customer",
      customerPhone: r.customerPhone || "",
      redemptions: 0,
      totalDiscount: 0,
      totalSpent: 0,
      codes: [],
    };
    existing.redemptions += 1;
    existing.totalDiscount = round2(existing.totalDiscount + toNumber(r.discountAmount));
    existing.totalSpent = round2(existing.totalSpent + toNumber(r.orderTotal));
    if (!existing.codes.includes(r.couponCode)) existing.codes.push(r.couponCode);
    customerMap.set(key, existing);
  }

  return {
    kpis: {
      totalCouponsGenerated,
      totalCouponsSent,
      totalCouponsRedeemed,
      pendingInstagramRequests,
      pendingWhatsAppRequests,
      totalDiscountAmount,
      totalCampaignRevenue,
      referralsTotal: referralRows.length,
      referralsRewarded: referralRows.filter((r) => r.rewardStatus === "rewarded").length,
      referralsPending: referralRows.filter((r) => r.rewardStatus === "pending").length,
      referralsFlagged: referralRows.filter((r) => r.rewardStatus === "flagged").length,
    },
    campaigns: Array.from(campaignMap.values()).sort((a, b) => b.revenueTotal - a.revenueTotal),
    customerHistory: Array.from(customerMap.values()).sort((a, b) => b.totalDiscount - a.totalDiscount),
    recentRedemptions: redemptionRows,
  };
}
