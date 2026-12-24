import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, coupons, profiles } from "@/db/schema";
import { ApiError, created, handle, ok, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { couponCreateSchema } from "@/lib/validation";
import { generateDailyCampaignCoupon, normalizePhone10 } from "@/lib/services/offers";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handle(async () => {
    await requirePermission("coupons.*");
    const url = new URL(request.url);
    const campaign = url.searchParams.get("campaign");
    const rows = await db
      .select({
        coupon: coupons,
        assignedName: profiles.fullName,
        assignedUserPhone: profiles.phone,
      })
      .from(coupons)
      .leftJoin(profiles, eq(profiles.id, coupons.assignedProfileId))
      .where(campaign ? and(eq(coupons.campaignKey, campaign)) : undefined)
      .orderBy(desc(coupons.createdAt));

    return ok(
      rows.map(({ coupon, assignedName, assignedUserPhone }) => ({
        ...coupon,
        assignedName: assignedName ?? null,
        assignedUserPhone: assignedUserPhone ?? coupon.assignedPhone ?? null,
      })),
    );
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const session = await requirePermission("coupons.*");
    const raw = await request.clone().json().catch(() => ({}));

    // Optional daily campaign code generator — NEVER invalidates older customer coupons!
    if (raw && raw.action === "generate_daily" && raw.offerId) {
      const coupon = await generateDailyCampaignCoupon({
        offerId: String(raw.offerId),
        adminId: session.id,
      });
      await db
        .insert(auditLogs)
        .values({
          actorId: /^[0-9a-f-]{36}$/i.test(session.id) ? session.id : null,
          action: "coupon.generate_daily",
          entity: "coupon",
          entityId: coupon.id,
          metadata: { code: coupon.couponCode, offerId: raw.offerId },
        })
        .catch(() => undefined);
      return created(coupon);
    }

    const payload = await parseBody(request, couponCreateSchema);

    const [existing] = await db
      .select({ id: coupons.id })
      .from(coupons)
      .where(eq(coupons.couponCode, payload.couponCode))
      .limit(1);
    if (existing) throw new ApiError("This coupon code already exists", 409, "DUPLICATE_COUPON");

    const expiryDate = payload.expiryDate
      ? new Date(payload.expiryDate)
      : new Date(Date.now() + payload.expiryDays * 24 * 60 * 60 * 1000);
    if (Number.isNaN(expiryDate.getTime())) {
      throw new ApiError("Invalid expiry date", 400, "INVALID_EXPIRY");
    }

    const [row] = await db
      .insert(coupons)
      .values({
        couponCode: payload.couponCode,
        title: payload.title,
        description: payload.description ?? null,
        discountType: payload.discountType,
        discountValue: payload.discountValue.toFixed(2),
        minimumOrderAmount: payload.minimumOrderAmount.toFixed(2),
        maximumDiscount:
          payload.maximumDiscount !== undefined && payload.maximumDiscount !== null
            ? payload.maximumDiscount.toFixed(2)
            : null,
        usageLimit: payload.usageLimit,
        perUserLimit: payload.perUserLimit ?? 1,
        expiryDate,
        campaignKey: payload.campaignKey ?? null,
        assignedProfileId: payload.assignedProfileId ?? null,
        assignedPhone: payload.assignedPhone ? normalizePhone10(payload.assignedPhone) : null,
        isProductCredit: Boolean(payload.isProductCredit),
        createdBy: /^[0-9a-f-]{36}$/i.test(session.id) ? session.id : null,
        rulesJson: payload.rulesJson ?? null,
      })
      .returning();

    await db
      .insert(auditLogs)
      .values({
        actorId: /^[0-9a-f-]{36}$/i.test(session.id) ? session.id : null,
        action: "coupon.create",
        entity: "coupon",
        entityId: row.id,
        metadata: { code: row.couponCode, campaignKey: row.campaignKey },
      })
      .catch(() => undefined);

    return created(row);
  });
}

const patchSchema = z.object({
  id: z.string().trim().min(1),
  status: z.enum(["active", "inactive", "deleted"]).optional(),
  markSent: z.boolean().optional(),
  sentChannel: z.string().trim().max(32).optional(),
  expiryDate: z.string().trim().optional(),
  usageLimit: z.coerce.number().int().min(1).max(1000000).optional(),
  minimumOrderAmount: z.coerce.number().min(0).max(100000).optional(),
});

export async function PATCH(request: Request) {
  return handle(async () => {
    await requirePermission("coupons.*");
    const payload = await parseBody(request, patchSchema);
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (payload.status) updates.status = payload.status;
    if (payload.markSent) {
      updates.sentAt = new Date();
      updates.sentChannel = payload.sentChannel ?? "whatsapp_manual";
    }
    if (payload.expiryDate) {
      const dt = new Date(payload.expiryDate);
      if (!Number.isNaN(dt.getTime())) updates.expiryDate = dt;
    }
    if (payload.usageLimit !== undefined) updates.usageLimit = payload.usageLimit;
    if (payload.minimumOrderAmount !== undefined) {
      updates.minimumOrderAmount = payload.minimumOrderAmount.toFixed(2);
    }

    const [row] = await db
      .update(coupons)
      .set(updates)
      .where(eq(coupons.id, payload.id))
      .returning();
    if (!row) throw new ApiError("Coupon not found", 404, "NOT_FOUND");
    return ok(row);
  });
}
