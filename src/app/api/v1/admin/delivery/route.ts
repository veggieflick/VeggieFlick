import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { appSettings, deliveryPartners, deliverySlots } from "@/db/schema";
import { handle, ok, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";

export const dynamic = "force-dynamic";

const DEFAULT_DELIVERY_CONFIG = {
  coverageRadius: 25,
  cuttingFee: 15,
  packingFee: 10,
  standardDeliveryFee: 30,
  isRainSurgeActive: false,
  rainSurgeFee: 25,
};

export async function GET() {
  return handle(async () => {
    await requirePermission("orders.read");

    const [slots, partners, cfgRow] = await Promise.all([
      db.select().from(deliverySlots).orderBy(asc(deliverySlots.sortOrder)),
      db.select().from(deliveryPartners).orderBy(asc(deliveryPartners.fullName)),
      db.select().from(appSettings).where(eq(appSettings.key, "delivery_config")).limit(1),
    ]);

    let config = DEFAULT_DELIVERY_CONFIG;
    if (cfgRow[0]?.value) {
      try {
        config = { ...DEFAULT_DELIVERY_CONFIG, ...JSON.parse(cfgRow[0].value) };
      } catch {
        // ignore
      }
    }

    return ok({ slots, partners, config });
  });
}

const patchSchema = z.object({
  config: z
    .object({
      coverageRadius: z.coerce.number().min(1).max(100),
      cuttingFee: z.coerce.number().min(0).max(500),
      packingFee: z.coerce.number().min(0).max(500),
      standardDeliveryFee: z.coerce.number().min(0).max(500),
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

    if (payload.config) {
      await db
        .insert(appSettings)
        .values({ key: "delivery_config", value: JSON.stringify(payload.config), updatedAt: new Date() })
        .onConflictDoUpdate({
          target: appSettings.key,
          set: { value: JSON.stringify(payload.config), updatedAt: new Date() },
        });
    }

    if (payload.slotUpdate) {
      const updates: Record<string, unknown> = { updatedAt: new Date() };
      if (payload.slotUpdate.status !== undefined) updates.status = payload.slotUpdate.status;
      if (payload.slotUpdate.maximumOrders !== undefined) updates.maximumOrders = payload.slotUpdate.maximumOrders;
      await db.update(deliverySlots).set(updates).where(eq(deliverySlots.id, payload.slotUpdate.id));
    }

    return ok({ updated: true });
  });
}
