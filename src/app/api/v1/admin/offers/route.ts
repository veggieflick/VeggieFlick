import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs, categories, coupons, products, productVariants, promotionalOffers } from "@/db/schema";
import { ApiError, handle, ok, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { offerUpdateSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

/** GET /api/v1/admin/offers — all 8 promotional offers + selectable products/combos for admin config. */
export async function GET() {
  return handle(async () => {
    await requirePermission("coupons.*");
    const [offers, productRows] = await Promise.all([
      db.select().from(promotionalOffers).orderBy(asc(promotionalOffers.sortOrder)),
      db
        .select({
          id: products.id,
          name: products.name,
          categorySlug: categories.slug,
          variantId: productVariants.id,
          variantName: productVariants.variantName,
          price: productVariants.sellingPrice,
        })
        .from(products)
        .innerJoin(categories, eq(categories.id, products.categoryId))
        .innerJoin(productVariants, eq(productVariants.productId, products.id))
        .where(eq(products.status, "active"))
        .orderBy(asc(products.name)),
    ]);

    // Deduplicate products keeping default/first variant for selector
    const uniqueProducts = new Map<
      string,
      { id: string; name: string; categorySlug: string; variantId: string; variantName: string; price: string }
    >();
    for (const p of productRows) {
      if (!uniqueProducts.has(p.id)) uniqueProducts.set(p.id, p);
    }

    return ok({
      offers,
      products: Array.from(uniqueProducts.values()),
    });
  });
}

/** PATCH /api/v1/admin/offers — update offer rules, expiry, discount, free-delivery threshold, combo/gift selections. */
export async function PATCH(request: Request) {
  return handle(async () => {
    const session = await requirePermission("coupons.*");
    const payload = await parseBody(request, offerUpdateSchema);

    const [existing] = await db
      .select()
      .from(promotionalOffers)
      .where(eq(promotionalOffers.id, payload.id))
      .limit(1);
    if (!existing) throw new ApiError("Offer not found", 404, "OFFER_NOT_FOUND");

    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (payload.title !== undefined) updates.title = payload.title;
    if (payload.subtitle !== undefined) updates.subtitle = payload.subtitle;
    if (payload.description !== undefined) updates.description = payload.description;
    if (payload.couponCode !== undefined) {
      updates.couponCode = payload.couponCode ? payload.couponCode.toUpperCase() : null;
    }
    if (payload.discountType !== undefined) updates.discountType = payload.discountType;
    if (payload.discountValue !== undefined) updates.discountValue = payload.discountValue.toFixed(2);
    if (payload.minOrderAmount !== undefined) updates.minOrderAmount = payload.minOrderAmount.toFixed(2);
    if (payload.maxDiscount !== undefined) {
      updates.maxDiscount = payload.maxDiscount === null ? null : payload.maxDiscount.toFixed(2);
    }
    if (payload.usageLimit !== undefined) updates.usageLimit = payload.usageLimit;
    if (payload.perUserLimit !== undefined) updates.perUserLimit = payload.perUserLimit;
    if (payload.expiryDays !== undefined) updates.expiryDays = payload.expiryDays;
    if (payload.startsAt !== undefined) updates.startsAt = payload.startsAt ? new Date(payload.startsAt) : null;
    if (payload.expiresAt !== undefined) updates.expiresAt = payload.expiresAt ? new Date(payload.expiresAt) : null;
    if (payload.isActive !== undefined) updates.isActive = payload.isActive;
    if (payload.isAutoApply !== undefined) updates.isAutoApply = payload.isAutoApply;
    if (payload.isProductCredit !== undefined) updates.isProductCredit = payload.isProductCredit;
    if (payload.configJson !== undefined) {
      updates.configJson = { ...(existing.configJson ?? {}), ...payload.configJson };
    }

    const [updated] = await db
      .update(promotionalOffers)
      .set(updates)
      .where(eq(promotionalOffers.id, payload.id))
      .returning();

    // Sync non-personal campaign master coupon (e.g. FRESH50, COMEBACK30, COMBO40) while preserving older issued customer coupons!
    if (updated.couponCode && updated.key !== "instagram_reward" && updated.key !== "whatsapp_reward" && updated.key !== "referral") {
      await db
        .update(coupons)
        .set({
          discountType: updated.discountType,
          discountValue: updated.discountValue,
          minimumOrderAmount: updated.minOrderAmount,
          maximumDiscount: updated.maxDiscount,
          usageLimit: updated.usageLimit,
          perUserLimit: updated.perUserLimit,
          expiryDate: updated.expiresAt ?? new Date(Date.now() + updated.expiryDays * 24 * 60 * 60 * 1000),
          status: updated.isActive ? "active" : "inactive",
          rulesJson: {
            firstOrderOnly: Boolean((updated.configJson as any)?.firstOrderOnly),
            secondOrderOnly: Boolean((updated.configJson as any)?.secondOrderOnly),
            requiredComboQty: (updated.configJson as any)?.requiredComboQty,
            eligibleComboIds: (updated.configJson as any)?.eligibleComboIds,
          },
          updatedAt: new Date(),
        })
        .where(eq(coupons.couponCode, updated.couponCode))
        .catch(() => undefined);
    }

    await db
      .insert(auditLogs)
      .values({
        actorId: /^[0-9a-f-]{36}$/i.test(session.id) ? session.id : null,
        action: "offer.update",
        entity: "promotional_offer",
        entityId: updated.id,
        metadata: { key: updated.key, isActive: updated.isActive },
      })
      .catch(() => undefined);

    return ok(updated);
  });
}
