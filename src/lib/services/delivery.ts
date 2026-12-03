import { asc, eq, and } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, deliverySlots } from "@/db/schema";
import { haversineKm, round2 } from "@/lib/utils";
import {
  FREE_DELIVERY_MIN_ORDER,
  DEFAULT_DELIVERY_CHARGE,
  DEFAULT_DELIVERY_CONFIG,
  SAMPLE_DISTANCE_RULES,
  CHARGE_SLABS,
  deliveryChargeForDistance,
  calculateDeliveryAndPayable,
  normalizeDeliveryConfig,
  validateAndSortDistanceRules,
  type DeliveryChargeConfig,
  type DistanceChargeRule,
} from "@/lib/delivery-slabs";

/** VeggieFlick Chennai Central Hub (Koyambedu wholesale market area). */
export const STORE_LOCATION = { lat: 13.0694, lng: 80.1948, label: "Koyambedu, Chennai" };
export const MAX_RADIUS_KM = 25;

export {
  FREE_DELIVERY_MIN_ORDER,
  DEFAULT_DELIVERY_CHARGE,
  DEFAULT_DELIVERY_CONFIG,
  SAMPLE_DISTANCE_RULES,
  CHARGE_SLABS,
  deliveryChargeForDistance,
  calculateDeliveryAndPayable,
  normalizeDeliveryConfig,
  validateAndSortDistanceRules,
  type DeliveryChargeConfig,
  type DistanceChargeRule,
};

const globalForDeliveryConfig = globalThis as typeof globalThis & {
  __veggieflickDeliveryConfig?: DeliveryChargeConfig;
};

export function setMemoryDeliveryConfigCache(config: DeliveryChargeConfig) {
  globalForDeliveryConfig.__veggieflickDeliveryConfig = normalizeDeliveryConfig(config);
}

export async function getDeliveryChargeConfig(): Promise<DeliveryChargeConfig> {
  try {
    const [row] = await db
      .select({ value: appSettings.value })
      .from(appSettings)
      .where(eq(appSettings.key, "delivery_config"))
      .limit(1);

    if (row?.value) {
      const parsed = JSON.parse(row.value) as Record<string, unknown>;
      const normalized = normalizeDeliveryConfig(parsed);
      globalForDeliveryConfig.__veggieflickDeliveryConfig = normalized;
      return normalized;
    }
  } catch (err) {
    console.warn("getDeliveryChargeConfig DB fallback:", err);
  }

  return globalForDeliveryConfig.__veggieflickDeliveryConfig ?? DEFAULT_DELIVERY_CONFIG;
}

export type RadiusCheck = {
  serviceable: boolean;
  distanceKm: number;
  maxRadiusKm: number;
  etaMinutes: number;
  message: string;
};

export function checkRadius(latitude: number, longitude: number): RadiusCheck {
  const distanceKm = haversineKm(STORE_LOCATION, { lat: latitude, lng: longitude });
  const etaMinutes = Math.max(35, Math.round(20 + Math.min(distanceKm, 30) * 2.4));
  return {
    serviceable: true,
    distanceKm,
    maxRadiusKm: 1000,
    etaMinutes,
    message: "Fresh delivery available to your location.",
  };
}

/** Estimate distance from a pincode when precise coordinates are unavailable. */
const PINCODE_DISTANCE: Record<string, number> = {
  "600001": 9.4,
  "600002": 8.7,
  "600004": 10.2,
  "600006": 8.1,
  "600017": 5.6,
  "600018": 8.9,
  "600020": 12.4,
  "600024": 2.9,
  "600026": 1.8,
  "600028": 10.8,
  "600032": 6.2,
  "600040": 4.1,
  "600042": 13.6,
  "600049": 15.4,
  "600050": 6.8,
  "600053": 12.1,
  "600056": 11.5,
  "600063": 17.2,
  "600064": 20.1,
  "600073": 21.4,
  "600077": 13.9,
  "600083": 6.4,
  "600087": 9.9,
  "600089": 12.7,
  "600091": 14.8,
  "600095": 18.3,
  "600096": 16.7,
  "600100": 19.6,
  "600119": 22.8,
  "600130": 24.3,
};

export function estimateDistanceFromAddress(input: {
  latitude?: number | null;
  longitude?: number | null;
  postalCode?: string | null;
}): number | null {
  if (
    typeof input.latitude === "number" &&
    typeof input.longitude === "number" &&
    Number.isFinite(input.latitude) &&
    Number.isFinite(input.longitude)
  ) {
    return haversineKm(STORE_LOCATION, { lat: input.latitude, lng: input.longitude });
  }
  const cleanPin = input.postalCode?.trim();
  if (cleanPin && PINCODE_DISTANCE[cleanPin] !== undefined) {
    return PINCODE_DISTANCE[cleanPin];
  }
  if (cleanPin?.startsWith("600") && /^\d{6}$/.test(cleanPin)) {
    const tail = Number(cleanPin.slice(3));
    return round2(Math.min(24, 4 + (Number.isFinite(tail) ? tail % 20 : 6)));
  }
  return null;
}

export const DEFAULT_NEXT_DAY_SLOTS = [
  {
    id: "slot-next-day-early",
    slotName: "Tomorrow Morning (06:00 AM – 08:00 AM)",
    startTime: "06:00:00",
    endTime: "08:00:00",
    maximumOrders: 50,
    bookedOrders: 4,
    available: true,
  },
  {
    id: "slot-next-day-morning",
    slotName: "Tomorrow Breakfast Slot (08:00 AM – 10:00 AM)",
    startTime: "08:00:00",
    endTime: "10:00:00",
    maximumOrders: 50,
    bookedOrders: 11,
    available: true,
  },
  {
    id: "slot-next-day-midday",
    slotName: "Tomorrow Midday (11:00 AM – 01:00 PM)",
    startTime: "11:00:00",
    endTime: "13:00:00",
    maximumOrders: 50,
    bookedOrders: 2,
    available: true,
  },
  {
    id: "slot-next-day-evening",
    slotName: "Tomorrow Evening (05:00 PM – 07:00 PM)",
    startTime: "17:00:00",
    endTime: "19:00:00",
    maximumOrders: 50,
    bookedOrders: 7,
    available: true,
  },
];

export async function listDeliverySlots() {
  try {
    const rows = await db
      .select()
      .from(deliverySlots)
      .where(eq(deliverySlots.status, "active"))
      .orderBy(asc(deliverySlots.sortOrder));

    if (rows && rows.length > 0) {
      return rows.map((slot) => ({
        id: slot.id,
        slotName: slot.slotName,
        startTime: slot.startTime,
        endTime: slot.endTime,
        maximumOrders: slot.maximumOrders,
        bookedOrders: slot.bookedOrders,
        available: slot.bookedOrders < slot.maximumOrders,
      }));
    }
  } catch (err) {
    console.warn("listDeliverySlots DB warning:", err);
  }

  return DEFAULT_NEXT_DAY_SLOTS;
}

export async function getSlot(slotId: string) {
  try {
    const [slot] = await db
      .select()
      .from(deliverySlots)
      .where(and(eq(deliverySlots.id, slotId), eq(deliverySlots.status, "active")))
      .limit(1);
    if (slot) return slot;
  } catch {
    // fallback
  }

  const match = DEFAULT_NEXT_DAY_SLOTS.find((s) => s.id === slotId) ?? DEFAULT_NEXT_DAY_SLOTS[0];
  return {
    id: match.id,
    slotName: match.slotName,
    startTime: match.startTime,
    endTime: match.endTime,
    maximumOrders: match.maximumOrders,
    bookedOrders: match.bookedOrders,
    status: "active" as const,
    sortOrder: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}
