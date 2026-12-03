import { round2 } from "@/lib/utils";

/** Per-order delivery charge applies (no free delivery threshold). */
export const FREE_DELIVERY_MIN_ORDER = 0;

/** Default delivery charge (₹50) when KM pricing is disabled or no rule matches. */
export const DEFAULT_DELIVERY_CHARGE = 50;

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
  { id: "rule-0-2", minKm: 0, maxKm: 2, charge: 50 },
  { id: "rule-2-5", minKm: 2, maxKm: 5, charge: 60 },
  { id: "rule-5-8", minKm: 5, maxKm: 8, charge: 80 },
  { id: "rule-8-10", minKm: 8, maxKm: 10, charge: 100 },
];

/** Legacy slab reference retained for backward compatibility. */
export const CHARGE_SLABS = [
  { upto: 5, charge: 50 },
  { upto: 10, charge: 50 },
  { upto: 15, charge: 50 },
  { upto: 25, charge: 50 },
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

  const defaultDeliveryCharge = hasExplicitDefault
    ? Math.max(0, round2(Number(src.defaultDeliveryCharge)))
    : DEFAULT_DELIVERY_CHARGE;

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
      // Preserve non-overlapping valid subset in order if stored payload had partial entries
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

export function calculateDeliveryAndPayable(params: {
  subtotal: number;
  discount?: number;
  taxAmount?: number;
  distanceKm?: number | null;
  isFreeDeliveryCoupon?: boolean;
  extraFee?: number;
  deliveryConfig?: Partial<DeliveryChargeConfig> | null;
}) {
  const subtotal = round2(params.subtotal || 0);
  const discount = round2(params.discount || 0);
  const taxAmount = round2(params.taxAmount || 0);

  // If basket is empty
  if (subtotal <= 0) {
    return {
      deliveryCharge: 0,
      payableAmount: 0,
      isFreeDelivery: false,
      amountToFreeDelivery: 0,
    };
  }

  const cfg = normalizeDeliveryConfig(params.deliveryConfig);
  const surgeExtra =
    params.extraFee !== undefined
      ? round2(Math.max(0, params.extraFee))
      : cfg.isRainSurgeActive && cfg.rainSurgeFee > 0
        ? round2(cfg.rainSurgeFee)
        : 0;

  // Only explicit free-delivery coupon waives delivery fee; otherwise admin-configured delivery charge applies
  const isFreeDelivery = Boolean(params.isFreeDeliveryCoupon);
  const baseDelivery = deliveryChargeForDistance(params.distanceKm, cfg);
  const deliveryCharge = isFreeDelivery ? 0 : round2(baseDelivery + surgeExtra);
  const payableAmount = round2(Math.max(0, subtotal - discount + deliveryCharge + taxAmount));

  return {
    deliveryCharge,
    payableAmount,
    isFreeDelivery,
    amountToFreeDelivery: 0,
  };
}
