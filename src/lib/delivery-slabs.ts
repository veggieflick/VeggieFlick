import { round2 } from "@/lib/utils";

/** Default free delivery threshold (₹599; Admin-configurable via Offers & Coupons → Free Delivery). */
export const FREE_DELIVERY_MIN_ORDER = 599;

/** Default minimum delivery charge (₹60) when KM pricing is disabled or no rule matches. */
export const DEFAULT_DELIVERY_CHARGE = 60;

export type DistanceChargeRule = {
  id: string;
  minKm: number;
  maxKm: number;
  charge: number;
};

export type DeliveryChargeConfig = {
  coverageRadius: number;
  cuttingFee: number;
  packingFee: number;
  defaultDeliveryCharge: number;
  standardDeliveryFee: number;
  isKmBasedPricingEnabled: boolean;
  distanceRules: DistanceChargeRule[];
  isRainSurgeActive: boolean;
  rainSurgeFee: number;
};

export const DEFAULT_DELIVERY_CONFIG: DeliveryChargeConfig = {
  coverageRadius: 25,
  cuttingFee: 15,
  packingFee: 10,
  defaultDeliveryCharge: DEFAULT_DELIVERY_CHARGE,
  standardDeliveryFee: DEFAULT_DELIVERY_CHARGE,
  isKmBasedPricingEnabled: false,
  distanceRules: [],
  isRainSurgeActive: false,
  rainSurgeFee: 25,
};

export const SAMPLE_DISTANCE_RULES: DistanceChargeRule[] = [
  { id: "rule-0-5", minKm: 0, maxKm: 5, charge: 60 },
  { id: "rule-5-10", minKm: 5, maxKm: 10, charge: 70 },
  { id: "rule-10-15", minKm: 10, maxKm: 15, charge: 85 },
  { id: "rule-15-25", minKm: 15, maxKm: 25, charge: 100 },
];

/** Legacy slab reference retained for backward compatibility. */
export const CHARGE_SLABS = [
  { upto: 5, charge: 60 },
  { upto: 10, charge: 60 },
  { upto: 15, charge: 60 },
  { upto: 25, charge: 60 },
];

export function validateAndSortDistanceRules(
  rules: DistanceChargeRule[],
): { valid: true; rules: DistanceChargeRule[] } | { valid: false; error: string } {
  const cleaned: DistanceChargeRule[] = [];

  for (const r of rules) {
    const minKm = Number(r.minKm);
    const maxKm = Number(r.maxKm);
    const charge = Number(r.charge);

    if (!Number.isFinite(minKm) || !Number.isFinite(maxKm) || !Number.isFinite(charge)) {
      return { valid: false, error: "Distance range and delivery charge must be valid numbers." };
    }
    if (minKm < 0) {
      return { valid: false, error: "Minimum distance cannot be negative." };
    }
    if (maxKm <= minKm) {
      return {
        valid: false,
        error: `Maximum distance (${maxKm} KM) must be greater than minimum distance (${minKm} KM).`,
      };
    }
    if (charge < 0 || charge > 10000) {
      return { valid: false, error: "Delivery charge must be between ₹0 and ₹10,000." };
    }

    cleaned.push({
      id: r.id?.trim() || `rule-${minKm}-${maxKm}`,
      minKm: round2(minKm),
      maxKm: round2(maxKm),
      charge: round2(charge),
    });
  }

  const sorted = [...cleaned].sort((a, b) => a.minKm - b.minKm || a.maxKm - b.maxKm);

  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (curr.minKm < prev.maxKm) {
      return {
        valid: false,
        error: `Distance ranges overlap: ${prev.minKm}–${prev.maxKm} KM conflicts with ${curr.minKm}–${curr.maxKm} KM.`,
      };
    }
  }

  return { valid: true, rules: sorted };
}

export function normalizeDeliveryConfig(
  raw?: Partial<DeliveryChargeConfig> | Record<string, unknown> | null,
): DeliveryChargeConfig {
  const src = (raw ?? {}) as Record<string, unknown>;

  const hasExplicitDefault =
    src.defaultDeliveryCharge !== undefined &&
    src.defaultDeliveryCharge !== null &&
    Number.isFinite(Number(src.defaultDeliveryCharge));

  const fallbackStandard =
    src.standardDeliveryFee !== undefined &&
    src.standardDeliveryFee !== null &&
    Number.isFinite(Number(src.standardDeliveryFee))
      ? Math.max(0, round2(Number(src.standardDeliveryFee)))
      : DEFAULT_DELIVERY_CHARGE;

  const defaultDeliveryCharge = hasExplicitDefault
    ? Math.max(0, round2(Number(src.defaultDeliveryCharge)))
    : fallbackStandard;

  const coverageRadius =
    src.coverageRadius !== undefined && Number.isFinite(Number(src.coverageRadius))
      ? Math.max(1, Number(src.coverageRadius))
      : DEFAULT_DELIVERY_CONFIG.coverageRadius;

  const cuttingFee =
    src.cuttingFee !== undefined && Number.isFinite(Number(src.cuttingFee))
      ? Math.max(0, round2(Number(src.cuttingFee)))
      : DEFAULT_DELIVERY_CONFIG.cuttingFee;

  const packingFee =
    src.packingFee !== undefined && Number.isFinite(Number(src.packingFee))
      ? Math.max(0, round2(Number(src.packingFee)))
      : DEFAULT_DELIVERY_CONFIG.packingFee;

  const isKmBasedPricingEnabled = Boolean(src.isKmBasedPricingEnabled ?? false);

  let distanceRules: DistanceChargeRule[] = [];
  if (Array.isArray(src.distanceRules)) {
    const validated = validateAndSortDistanceRules(src.distanceRules as DistanceChargeRule[]);
    if (validated.valid) {
      distanceRules = validated.rules;
    } else {
      const candidate: DistanceChargeRule[] = [];
      for (const item of src.distanceRules as DistanceChargeRule[]) {
        const test = validateAndSortDistanceRules([...candidate, item]);
        if (test.valid) candidate.push(item);
      }
      const sorted = validateAndSortDistanceRules(candidate);
      distanceRules = sorted.valid ? sorted.rules : [];
    }
  }

  const isRainSurgeActive = Boolean(src.isRainSurgeActive ?? false);
  const rainSurgeFee =
    src.rainSurgeFee !== undefined && Number.isFinite(Number(src.rainSurgeFee))
      ? Math.max(0, round2(Number(src.rainSurgeFee)))
      : DEFAULT_DELIVERY_CONFIG.rainSurgeFee;

  return {
    coverageRadius,
    cuttingFee,
    packingFee,
    defaultDeliveryCharge,
    standardDeliveryFee: defaultDeliveryCharge,
    isKmBasedPricingEnabled,
    distanceRules,
    isRainSurgeActive,
    rainSurgeFee,
  };
}

export function deliveryChargeForDistance(
  distanceKm: number | null | undefined,
  deliveryConfig?: Partial<DeliveryChargeConfig> | null,
): number {
  const cfg = normalizeDeliveryConfig(deliveryConfig);
  const fallbackCharge = cfg.defaultDeliveryCharge;

  if (!cfg.isKmBasedPricingEnabled) {
    return fallbackCharge;
  }

  if (typeof distanceKm !== "number" || !Number.isFinite(distanceKm) || distanceKm < 0) {
    return fallbackCharge;
  }

  if (!cfg.distanceRules || cfg.distanceRules.length === 0) {
    return fallbackCharge;
  }

  const matched = cfg.distanceRules.find(
    (rule) => distanceKm >= rule.minKm && distanceKm <= rule.maxKm,
  );

  return matched ? round2(matched.charge) : fallbackCharge;
}

export function formatDeliveryChargeBanner(
  deliveryConfig?: Partial<DeliveryChargeConfig> | null,
): string {
  const cfg = normalizeDeliveryConfig(deliveryConfig);
  if (!cfg.isKmBasedPricingEnabled || cfg.distanceRules.length === 0) {
    return `Per-Order Delivery: ₹${cfg.defaultDeliveryCharge} flat within ${cfg.coverageRadius} km (No Free Delivery)`;
  }

  const allCharges = cfg.distanceRules.map((r) => round2(r.charge));
  const minCharge = Math.min(...allCharges);
  const maxCharge = Math.max(...allCharges);
  if (minCharge === maxCharge) {
    return `Per-Order Delivery: ₹${minCharge} within ${cfg.coverageRadius} km (No Free Delivery)`;
  }
  return `Per-Order Delivery: ₹${minCharge} – ₹${maxCharge} by distance within ${cfg.coverageRadius} km`;
}

export function calculateDeliveryAndPayable(params: {
  subtotal: number;
  discount?: number;
  taxAmount?: number;
  distanceKm?: number | null;
  isFreeDeliveryCoupon?: boolean;
  freeDeliveryThreshold?: number | null;
  extraFee?: number;
  deliveryConfig?: Partial<DeliveryChargeConfig> | null;
}) {
  const subtotal = round2(params.subtotal || 0);
  const discount = round2(params.discount || 0);
  const taxAmount = round2(params.taxAmount || 0);

  if (subtotal <= 0) {
    return {
      deliveryCharge: 0,
      payableAmount: 0,
      isFreeDelivery: false,
      amountToFreeDelivery: 0,
      freeDeliveryThreshold: Math.max(0, round2(params.freeDeliveryThreshold ?? 0)),
    };
  }

  const cfg = normalizeDeliveryConfig(params.deliveryConfig);
  const surgeExtra =
    params.extraFee !== undefined
      ? round2(Math.max(0, params.extraFee))
      : cfg.isRainSurgeActive && cfg.rainSurgeFee > 0
        ? round2(cfg.rainSurgeFee)
        : 0;

  const threshold = Math.max(0, round2(params.freeDeliveryThreshold ?? 0));
  const qualifiesByThreshold = threshold > 0 && subtotal >= threshold;
  const isFreeDelivery = Boolean(params.isFreeDeliveryCoupon) || qualifiesByThreshold;
  const baseDelivery = deliveryChargeForDistance(params.distanceKm, cfg);
  const deliveryCharge = isFreeDelivery ? 0 : round2(baseDelivery + surgeExtra);
  const payableAmount = round2(Math.max(0, subtotal - discount + deliveryCharge + taxAmount));
  const amountToFreeDelivery = threshold > 0 ? round2(Math.max(0, threshold - subtotal)) : 0;

  return {
    deliveryCharge,
    payableAmount,
    isFreeDelivery,
    amountToFreeDelivery,
    freeDeliveryThreshold: threshold,
  };
}
