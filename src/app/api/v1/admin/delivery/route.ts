import { revalidatePath } from "next/cache";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { appSettings, deliveryPartners, deliverySlots } from "@/db/schema";
import { ApiError, handle, ok, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import {
  getDeliveryChargeConfig,
  normalizeDeliveryConfig,
  setMemoryDeliveryConfigCache,
  validateAndSortDistanceRules,
} from "@/lib/services/delivery";

export const dynamic = "force-dynamic";

export async function GET() {
  return handle(async () => {
    await requirePermission("orders.read");

    const [slots, partners, config] = await Promise.all([
      db.select().from(deliverySlots).orderBy(asc(deliverySlots.sortOrder)).catch(() => []),
      db.select().from(deliveryPartners).orderBy(asc(deliveryPartners.fullName)).catch(() => []),
      getDeliveryChargeConfig(),
    ]);

    return ok({ slots, partners, config });
  });
}

const distanceRuleSchema = z.object({
  id: z.string().trim().min(1).max(60),
  minKm: z.coerce.number().min(0).max(500),
  maxKm: z.coerce.number().min(0.1).max(500),
  charge: z.coerce.number().min(0).max(10000),
});

const patchSchema = z.object({
  config: z
    .object({
      coverageRadius: z.coerce.number().min(1).max(100),
      cuttingFee: z.coerce.number().min(0).max(500),
      packingFee: z.coerce.number().min(0).max(500),
      defaultDeliveryCharge: z.coerce.number().min(0).max(10000).optional(),
      standardDeliveryFee: z.coerce.number().min(0).max(10000).optional(),
      isKmBasedPricingEnabled: z.boolean().optional(),
      distanceRules: z.array(distanceRuleSchema).max(50).optional(),
      isRainSurgeActive: z.boolean(),
      rainSurgeFee: z.coerce.number().min(0).max(500),
    })
    .optional(),
  slotUpdate: z
    .object({
      id: z.string().uuid(),
      status: z.enum(["active", "inactive"]).optional(),
      maximumOrders: z.coerce.number().int().min(1).max(1000).optional(),
    })
    .optional(),
});

export async function PATCH(request: Request) {
  return handle(async () => {
    await requirePermission("orders.update");
    const payload = await parseBody(request, patchSchema);

    let savedConfig = null;

    if (payload.config) {
      const existing = await getDeliveryChargeConfig();

      if (payload.config.distanceRules !== undefined) {
        const check = validateAndSortDistanceRules(payload.config.distanceRules);
        if (!check.valid) {
          throw new ApiError(check.error, 422, "OVERLAPPING_DISTANCE_RULES");
        }
      }

      const defaultCharge =
        payload.config.defaultDeliveryCharge !== undefined
          ? payload.config.defaultDeliveryCharge
          : payload.config.standardDeliveryFee !== undefined
            ? payload.config.standardDeliveryFee
            : existing.defaultDeliveryCharge;

      const normalized = normalizeDeliveryConfig({
        ...existing,
        ...payload.config,
        defaultDeliveryCharge: defaultCharge,
        standardDeliveryFee: defaultCharge,
        isKmBasedPricingEnabled:
          payload.config.isKmBasedPricingEnabled !== undefined
            ? payload.config.isKmBasedPricingEnabled
            : existing.isKmBasedPricingEnabled,
        distanceRules:
          payload.config.distanceRules !== undefined
            ? payload.config.distanceRules
            : existing.distanceRules,
      });

      setMemoryDeliveryConfigCache(normalized);
      savedConfig = normalized;

      await db
        .insert(appSettings)
        .values({ key: "delivery_config", value: JSON.stringify(normalized), updatedAt: new Date() })
        .onConflictDoUpdate({
          target: appSettings.key,
          set: { value: JSON.stringify(normalized), updatedAt: new Date() },
        });
    }

    if (payload.slotUpdate) {
      const updates: Record<string, unknown> = { updatedAt: new Date() };
      if (payload.slotUpdate.status !== undefined) updates.status = payload.slotUpdate.status;
      if (payload.slotUpdate.maximumOrders !== undefined) updates.maximumOrders = payload.slotUpdate.maximumOrders;
      await db.update(deliverySlots).set(updates).where(eq(deliverySlots.id, payload.slotUpdate.id));
    }

    revalidatePath("/", "layout");
    return ok({ updated: true, ...(savedConfig ? { config: savedConfig } : {}) });
  });
}
