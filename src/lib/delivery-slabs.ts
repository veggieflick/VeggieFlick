import { round2 } from "@/lib/utils";

/** Per-order delivery charge applies (no free delivery threshold). */
export const FREE_DELIVERY_MIN_ORDER = 0;

export const CHARGE_SLABS = [
  { upto: 5, charge: 30 },
  { upto: 10, charge: 50 },
  { upto: 15, charge: 70 },
  { upto: 25, charge: 100 },
];

export function deliveryChargeForDistance(distanceKm: number): number {
  if (distanceKm <= 0) return 30;
  const slab = CHARGE_SLABS.find((s) => distanceKm <= s.upto);
  return slab ? slab.charge : 100;
}

export function calculateDeliveryAndPayable(params: {
  subtotal: number;
  discount?: number;
  taxAmount?: number;
  distanceKm?: number | null;
  isFreeDeliveryCoupon?: boolean;
  extraFee?: number;
}) {
  const subtotal = round2(params.subtotal || 0);
  const discount = round2(params.discount || 0);
  const taxAmount = round2(params.taxAmount || 0);
  const extraFee = round2(params.extraFee || 0);

  // If basket is empty
  if (subtotal <= 0) {
    return {
      deliveryCharge: 0,
      payableAmount: 0,
      isFreeDelivery: false,
      amountToFreeDelivery: 0,
    };
  }

  // Only explicit free-delivery coupon waives delivery fee; otherwise per-order distance fee applies
  const isFreeDelivery = Boolean(params.isFreeDeliveryCoupon);
  const distance = typeof params.distanceKm === "number" && params.distanceKm > 0 ? params.distanceKm : 6;
  const deliveryCharge = isFreeDelivery ? 0 : round2(deliveryChargeForDistance(distance) + extraFee);
  const payableAmount = round2(Math.max(0, subtotal - discount + deliveryCharge + taxAmount));

  return {
    deliveryCharge,
    payableAmount,
    isFreeDelivery,
    amountToFreeDelivery: 0,
  };
}
