"use client";

/**
 * GA4 E-commerce dataLayer helper.
 * STRICT PRIVACY: never send PII (name, phone, email, address, or user ID).
 * All GA4 / Meta Pixel tags live inside GTM only.
 */

export type Ga4Item = {
  item_id: string;
  item_name: string;
  item_category?: string;
  item_variant?: string;
  price: number;
  quantity: number;
};

type DataLayerWindow = Window & {
  dataLayer?: Array<Record<string, unknown>>;
};

function pushEcommerceEvent(event: string, ecommerce: Record<string, unknown>): void {
  if (typeof window === "undefined") return;
  try {
    const win = window as DataLayerWindow;
    win.dataLayer = win.dataLayer || [];
    // Clear prior ecommerce object so GTM never merges stale keys between events.
    win.dataLayer.push({ ecommerce: null });
    win.dataLayer.push({
      event,
      ecommerce: {
        currency: "INR",
        ...ecommerce,
      },
    });
  } catch {
    // Analytics must never break storefront UX.
  }
}

export function trackViewItem(item: Ga4Item): void {
  const value = Number((Number(item.price || 0) * Math.max(1, item.quantity || 1)).toFixed(2));
  pushEcommerceEvent("view_item", {
    value,
    items: [item],
  });
}

export function trackAddToCart(item: Ga4Item): void {
  const qty = Math.max(1, Number(item.quantity || 1));
  const unitPrice = Number(Number(item.price || 0).toFixed(2));
  pushEcommerceEvent("add_to_cart", {
    value: Number((unitPrice * qty).toFixed(2)),
    items: [{ ...item, price: unitPrice, quantity: qty }],
  });
}

export function trackBeginCheckout(params: {
  value: number;
  coupon?: string | null;
  items: Ga4Item[];
}): void {
  if (!params.items || params.items.length === 0) return;
  pushEcommerceEvent("begin_checkout", {
    value: Number(Number(params.value || 0).toFixed(2)),
    ...(params.coupon ? { coupon: params.coupon } : {}),
    items: params.items,
  });
}

/**
 * Fires GA4 purchase event strictly once per order_id across refreshes.
 * Call ONLY after Razorpay signature verification succeeds or a COD order is saved.
 */
export function trackPurchaseOnce(params: {
  orderId: string;
  orderNumber?: string;
  value: number;
  shipping?: number;
  coupon?: string | null;
  items: Ga4Item[];
}): void {
  if (typeof window === "undefined") return;
  const dedupeId = (params.orderId || params.orderNumber || "").trim();
  if (!dedupeId) return;

  const storageKey = `vf_ga4_purchased_${dedupeId}`;
  try {
    if (window.localStorage.getItem(storageKey) === "1") {
      return;
    }
    window.localStorage.setItem(storageKey, "1");
  } catch {
    // If storage is blocked, still avoid throwing.
  }

  pushEcommerceEvent("purchase", {
    transaction_id: params.orderNumber || dedupeId,
    value: Number(Number(params.value || 0).toFixed(2)),
    ...(params.shipping !== undefined
      ? { shipping: Number(Number(params.shipping).toFixed(2)) }
      : {}),
    ...(params.coupon ? { coupon: params.coupon } : {}),
    items: params.items,
  });
}
