import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { addresses, cartItems, carts, coupons, inventory, productVariants, products } from "@/db/schema";
import { ApiError } from "@/lib/api";
import { getOrCreateGuestToken, getSession, readGuestToken } from "@/lib/auth";
import { round2, toNumber } from "@/lib/utils";
import {
  calculateDeliveryAndPayable,
  type DeliveryChargeConfig,
} from "@/lib/delivery-slabs";
import { estimateDistanceFromAddress, getDeliveryChargeConfig } from "@/lib/services/delivery";
import {
  getEligibleFreeMiniProduct,
  getFreeDeliveryThreshold,
  validateCouponStrict,
  type EligibleFreeGift,
} from "@/lib/services/offers";
import { FALLBACK_COUPONS } from "@/lib/data/fallback-content";
import { FALLBACK_PRODUCTS } from "@/lib/services/catalog";

export type CartLine = {
  id: string;
  productId: string;
  variantId: string;
  name: string;
  slug: string;
  emoji: string;
  variantName: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  mrp: number;
  taxPercentage: number;
  totalPrice: number;
  availableStock: number;
};

export type CartTotals = {
  subtotal: number;
  savings: number;
  discount: number;
  deliveryCharge: number;
  taxAmount: number;
  grandTotal: number;
  couponCode: string | null;
  couponTitle?: string | null;
  isFreeDelivery?: boolean;
  isAutoFreeDelivery?: boolean;
  freeDeliveryThreshold: number;
  amountToFreeDelivery: number;
  freeMiniProduct?: EligibleFreeGift | null;
};

export type CartSummary = {
  cartId: string;
  items: CartLine[];
  totals: CartTotals;
  itemCount: number;
};

const EMPTY_TOTALS: CartTotals = {
  subtotal: 0,
  savings: 0,
  discount: 0,
  deliveryCharge: 0,
  taxAmount: 0,
  grandTotal: 0,
  couponCode: null,
  isFreeDelivery: false,
  freeDeliveryThreshold: 0,
  amountToFreeDelivery: 0,
};

export const EMPTY_CART: CartSummary = {
  cartId: "",
  items: [],
  totals: EMPTY_TOTALS,
  itemCount: 0,
};

async function findCartRow(create: boolean) {
  try {
    const session = await getSession().catch(() => null);

    if (session && isUuid(session.id)) {
      const [existing] = await db
        .select()
        .from(carts)
        .where(and(eq(carts.profileId, session.id), isNull(carts.deletedAt)))
        .limit(1)
        .catch(() => []);
      if (existing) return existing;
      if (!create) return null;
      const [row] = await db.insert(carts).values({ profileId: session.id }).returning().catch(() => []);
      return row ?? null;
    }

    const token = create ? await getOrCreateGuestToken().catch(() => null) : await readGuestToken().catch(() => null);
    if (!token) return null;

    const [existing] = await db
      .select()
      .from(carts)
      .where(and(eq(carts.guestToken, token), isNull(carts.profileId)))
      .limit(1)
      .catch(() => []);
    if (existing) return existing;
    if (!create) return null;
    const [row] = await db.insert(carts).values({ guestToken: token }).returning().catch(() => []);
    return row ?? null;
  } catch (err) {
    console.warn("findCartRow warning:", err);
    return null;
  }
}

export async function loadCartLines(cartId: string): Promise<CartLine[]> {
  try {
    const rows = await db
      .select({
        id: cartItems.id,
        productId: cartItems.productId,
        variantId: cartItems.variantId,
        quantity: cartItems.quantity,
        name: products.name,
        slug: products.slug,
        emoji: products.emoji,
        variantName: productVariants.variantName,
        unit: productVariants.unit,
        sellingPrice: productVariants.sellingPrice,
        mrp: productVariants.mrp,
        taxPercentage: productVariants.taxPercentage,
        availableStock: inventory.availableStock,
      })
      .from(cartItems)
      .innerJoin(products, eq(products.id, cartItems.productId))
      .innerJoin(productVariants, eq(productVariants.id, cartItems.variantId))
      .leftJoin(inventory, eq(inventory.variantId, cartItems.variantId))
      .where(eq(cartItems.cartId, cartId))
      .orderBy(cartItems.createdAt);

    return rows.map((row) => {
      const unitPrice = toNumber(row.sellingPrice);
      return {
        id: row.id,
        productId: row.productId,
        variantId: row.variantId,
        name: row.name,
        slug: row.slug,
        emoji: row.emoji,
        variantName: row.variantName,
        unit: row.unit,
        quantity: row.quantity,
        unitPrice,
        mrp: toNumber(row.mrp),
        taxPercentage: toNumber(row.taxPercentage),
        totalPrice: round2(unitPrice * row.quantity),
        availableStock: row.availableStock ?? 0,
      };
    });
  } catch (err) {
    console.warn("loadCartLines warning:", err);
    return [];
  }
}

export async function validateCoupon(
  code: string,
  subtotal: number,
  options?: { profileId?: string | null; phone?: string | null; items?: Array<{ productId: string; quantity: number }> },
) {
  try {
    return await validateCouponStrict({
      code,
      subtotal,
      profileId: options?.profileId ?? null,
      phone: options?.phone ?? null,
      items: options?.items ?? [],
    });
  } catch (err) {
    if (err instanceof ApiError) throw err;
    console.warn("validateCoupon db error:", err);
  }

  // Fallback only if DB is unreachable
  const upper = code.trim().toUpperCase();
  const fb = FALLBACK_COUPONS.find((c) => c.couponCode === upper);
  if (!fb) throw new ApiError("This coupon code is not valid", 404, "COUPON_NOT_FOUND");
  if (fb.expiryDate.getTime() < Date.now())
    throw new ApiError("This coupon has expired", 400, "COUPON_EXPIRED");
  if (subtotal < toNumber(fb.minimumOrderAmount))
    throw new ApiError(
      `Add items worth ₹${Math.ceil(toNumber(fb.minimumOrderAmount) - subtotal)} more to use ${fb.couponCode}`,
      400,
      "COUPON_MIN_ORDER",
    );
  return { ...fb, usedCount: 0, usageLimit: 10000 };
}

export function computeDiscount(
  coupon: { discountType: string; discountValue: string; maximumDiscount: string | null } | null,
  subtotal: number,
): { discount: number; freeDelivery: boolean } {
  if (!coupon) return { discount: 0, freeDelivery: false };
  if (coupon.discountType === "free_delivery") return { discount: 0, freeDelivery: true };
  if (coupon.discountType === "percentage") {
    const raw = (subtotal * toNumber(coupon.discountValue)) / 100;
    const cap = coupon.maximumDiscount ? toNumber(coupon.maximumDiscount) : raw;
    return { discount: round2(Math.min(raw, cap)), freeDelivery: false };
  }
  return { discount: round2(Math.min(toNumber(coupon.discountValue), subtotal)), freeDelivery: false };
}

export function computeTotals(
  items: CartLine[],
  coupon: { discountType: string; discountValue: string; maximumDiscount: string | null; title?: string | null } | null,
  couponCode: string | null,
  distanceKm: number | null = null,
  deliveryConfig: Partial<DeliveryChargeConfig> | null = null,
  freeDeliveryThreshold = 0,
  freeMiniProduct: EligibleFreeGift | null = null,
): CartTotals {
  const subtotal = round2(items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0));
  const savings = round2(
    items.reduce((sum, item) => sum + Math.max(0, item.mrp - item.unitPrice) * item.quantity, 0),
  );
  const { discount, freeDelivery: couponFreeDelivery } = computeDiscount(coupon, subtotal);
  const taxAmount = 0;

  const {
    deliveryCharge,
    payableAmount,
    isFreeDelivery,
    amountToFreeDelivery,
    freeDeliveryThreshold: resolvedThreshold,
  } = calculateDeliveryAndPayable({
    subtotal,
    discount,
    taxAmount,
    distanceKm,
    isFreeDeliveryCoupon: couponFreeDelivery,
    freeDeliveryThreshold,
    deliveryConfig,
  });

  const isAutoFreeDelivery = !couponFreeDelivery && resolvedThreshold > 0 && subtotal >= resolvedThreshold;

  return {
    subtotal,
    savings,
    discount,
    deliveryCharge,
    taxAmount,
    grandTotal: items.length === 0 ? 0 : payableAmount,
    couponCode,
    couponTitle: coupon?.title ?? null,
    isFreeDelivery,
    isAutoFreeDelivery,
    freeDeliveryThreshold: resolvedThreshold,
    amountToFreeDelivery,
    freeMiniProduct,
  };
}

async function persistTotals(cartId: string, totals: CartTotals) {
  await db
    .update(carts)
    .set({
      subtotal: String(totals.subtotal),
      discount: String(totals.discount),
      deliveryCharge: String(totals.deliveryCharge),
      taxAmount: String(totals.taxAmount),
      grandTotal: String(totals.grandTotal),
      couponCode: totals.couponCode,
      updatedAt: new Date(),
    })
    .where(eq(carts.id, cartId));
}

const globalForCartMemory = globalThis as typeof globalThis & {
  __veggieflickMemoryCarts?: Map<string, Map<string, CartLine>>;
  __veggieflickMemoryCoupons?: Map<string, any>;
};

const memoryCartBuckets =
  globalForCartMemory.__veggieflickMemoryCarts ?? new Map<string, Map<string, CartLine>>();
const memoryCouponBuckets =
  globalForCartMemory.__veggieflickMemoryCoupons ?? new Map<string, any>();

if (process.env.NODE_ENV !== "production") {
  globalForCartMemory.__veggieflickMemoryCarts = memoryCartBuckets;
  globalForCartMemory.__veggieflickMemoryCoupons = memoryCouponBuckets;
}

async function getMemoryBucketKey(create = false): Promise<string> {
  const session = await getSession().catch(() => null);
  if (session?.id) return `usr:${session.id}`;
  const token = create
    ? await getOrCreateGuestToken().catch(() => "guest-default")
    : (await readGuestToken().catch(() => null)) || "guest-default";
  return `guest:${token}`;
}

function getBucketMap(bucketKey: string): Map<string, CartLine> {
  let map = memoryCartBuckets.get(bucketKey);
  if (!map) {
    map = new Map<string, CartLine>();
    memoryCartBuckets.set(bucketKey, map);
  }
  return map;
}

const isUuid = (val: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

async function resolveDefaultUserDistanceKm(profileId?: string | null): Promise<number | null> {
  if (!profileId || !isUuid(profileId)) return null;
  try {
    const [addr] = await db
      .select({
        latitude: addresses.latitude,
        longitude: addresses.longitude,
        postalCode: addresses.postalCode,
      })
      .from(addresses)
      .where(eq(addresses.profileId, profileId))
      .orderBy(desc(addresses.isDefault), desc(addresses.createdAt))
      .limit(1);
    return addr ? estimateDistanceFromAddress(addr) : null;
  } catch {
    return null;
  }
}

async function getMemoryCartSummary(
  create = false,
  overrideDistanceKm?: number | null,
): Promise<CartSummary> {
  const bucketKey = await getMemoryBucketKey(create);
  const bucket = getBucketMap(bucketKey);
  const items = Array.from(bucket.values());
  const appliedCoupon = memoryCouponBuckets.get(bucketKey) ?? null;
  const [deliveryConfig, freeDeliveryThreshold] = await Promise.all([
    getDeliveryChargeConfig(),
    getFreeDeliveryThreshold(),
  ]);
  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const freeMiniProduct = await getEligibleFreeMiniProduct(
    subtotal,
    items.map((i) => i.productId),
  );

  let distanceKm: number | null = overrideDistanceKm ?? null;
  if (overrideDistanceKm === undefined && bucketKey.startsWith("usr:")) {
    distanceKm = await resolveDefaultUserDistanceKm(bucketKey.slice(4));
  }

  const totals = computeTotals(
    items,
    appliedCoupon,
    appliedCoupon?.couponCode ?? null,
    distanceKm,
    deliveryConfig,
    freeDeliveryThreshold,
    freeMiniProduct,
  );
  return {
    cartId: bucketKey,
    items,
    totals,
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
  };
}

export async function getCartSummary(
  create = false,
  overrideDistanceKm?: number | null,
): Promise<CartSummary> {
  try {
    const cart = await findCartRow(create);
    if (cart) {
      const items = await loadCartLines(cart.id);
      if (items.length > 0) {
        const session = await getSession().catch(() => null);
        const subtotalBefore = items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
        let couponUsable: any = null;
        if (cart.couponCode) {
          try {
            couponUsable = await validateCouponStrict({
              code: cart.couponCode,
              subtotal: subtotalBefore,
              profileId: cart.profileId ?? session?.id ?? null,
              phone: session?.phone ?? null,
              items: items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
            });
          } catch {
            couponUsable = null;
          }
        }

        const [deliveryConfig, freeDeliveryThreshold, freeMiniProduct] = await Promise.all([
          getDeliveryChargeConfig(),
          getFreeDeliveryThreshold(),
          getEligibleFreeMiniProduct(
            subtotalBefore,
            items.map((i) => i.productId),
          ),
        ]);
        const distanceKm =
          overrideDistanceKm !== undefined
            ? overrideDistanceKm
            : await resolveDefaultUserDistanceKm(cart.profileId);

        const totals = computeTotals(
          items,
          couponUsable,
          couponUsable?.couponCode ?? null,
          distanceKm,
          deliveryConfig,
          freeDeliveryThreshold,
          freeMiniProduct,
        );
        await persistTotals(cart.id, totals).catch(() => undefined);

        return {
          cartId: cart.id,
          items,
          totals,
          itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
        };
      }
    }
  } catch (err) {
    console.warn("getCartSummary warning:", err);
  }

  return getMemoryCartSummary(create, overrideDistanceKm);
}

export async function addToCart(input: {
  productId: string;
  variantId: string;
  quantity: number;
  customWeight?: string;
  customPrice?: number;
  customIngredients?: string[];
}) {
  let targetVariantId = input.variantId;
  try {
    const cart = await findCartRow(true);
    if (cart && isUuid(input.productId)) {
      // If customWeight is passed (e.g. "500g", "1kg", "2kg"), try to resolve matching product variant in DB
      if (input.customWeight) {
        const allProductVars = await db
          .select({
            id: productVariants.id,
            variantName: productVariants.variantName,
          })
          .from(productVariants)
          .where(and(eq(productVariants.productId, input.productId), eq(productVariants.status, "active")));
        const normW = input.customWeight.toLowerCase().replace(/\s+/g, "");
        const matchedVar = allProductVars.find((v) =>
          v.variantName.toLowerCase().replace(/\s+/g, "").includes(normW)
        );
        if (matchedVar) targetVariantId = matchedVar.id;
      }

      if (isUuid(targetVariantId)) {
        const [variant] = await db
          .select({
            id: productVariants.id,
            productId: productVariants.productId,
            sellingPrice: productVariants.sellingPrice,
            status: productVariants.status,
            availableStock: inventory.availableStock,
          })
          .from(productVariants)
          .leftJoin(inventory, eq(inventory.variantId, productVariants.id))
          .where(eq(productVariants.id, targetVariantId))
          .limit(1);

        if (variant && variant.status === "active" && variant.productId === input.productId) {
          const [existing] = await db
            .select()
            .from(cartItems)
            .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.variantId, targetVariantId)))
            .limit(1);

          const nextQuantity = (existing?.quantity ?? 0) + input.quantity;
          const stock = variant.availableStock ?? 0;
          if (nextQuantity <= stock) {
            const unitPrice = input.customPrice && input.customPrice > 0 ? input.customPrice : toNumber(variant.sellingPrice);
            if (existing) {
              await db
                .update(cartItems)
                .set({
                  quantity: nextQuantity,
                  unitPrice: String(unitPrice),
                  totalPrice: String(round2(unitPrice * nextQuantity)),
                  updatedAt: new Date(),
                })
                .where(eq(cartItems.id, existing.id));
            } else {
              await db.insert(cartItems).values({
                cartId: cart.id,
                productId: input.productId,
                variantId: targetVariantId,
                quantity: input.quantity,
                unitPrice: String(unitPrice),
                totalPrice: String(round2(unitPrice * input.quantity)),
              });
            }
            return getCartSummary(true);
          }
        }
      }
    }
  } catch (err) {
    console.warn("addToCart db warning:", err);
  }

  // Fallback in-memory multi-product cart (isolated per user/guest bucket)
  const bucketKey = await getMemoryBucketKey(true);
  const memoryCartMap = getBucketMap(bucketKey);
  const fb = FALLBACK_PRODUCTS.find(
    (p) =>
      p.variantId === targetVariantId ||
      p.id === input.productId ||
      p.variants?.some((v) => v.id === targetVariantId)
  );
  const fbVariant = fb?.variants?.find((v) => v.id === targetVariantId);
  const lineKey = input.customWeight ? `${targetVariantId}:${input.customWeight}` : targetVariantId;
  const existingLine = memoryCartMap.get(lineKey);
  const nextQty = (existingLine?.quantity ?? 0) + input.quantity;
  const effectivePrice =
    input.customPrice && input.customPrice > 0
      ? input.customPrice
      : fbVariant
        ? fbVariant.sellingPrice
        : fb
          ? fb.price
          : 35;
  const effectiveVariant = input.customWeight
    ? input.customIngredients?.length
      ? `${input.customWeight} (${input.customIngredients.slice(0, 3).join(", ")}${input.customIngredients.length > 3 ? "…" : ""})`
      : input.customWeight
    : fbVariant
      ? fbVariant.variantName
      : fb
        ? fb.variantName
        : "100 g";

  const line: CartLine = {
    id: `line-${lineKey}`,
    productId: fb ? fb.id : input.productId,
    variantId: targetVariantId,
    name: fb ? fb.name : "Fresh Produce",
    slug: fb ? fb.slug : "fresh-produce",
    emoji: fb ? fb.emoji : "vegetables",
    variantName: effectiveVariant,
    unit: fb ? fb.unit : "g",
    quantity: nextQty,
    unitPrice: effectivePrice,
    mrp: fbVariant ? Math.max(fbVariant.mrp, effectivePrice) : fb ? Math.max(fb.mrp, effectivePrice) : Math.max(45, effectivePrice),
    taxPercentage: 0,
    totalPrice: round2(effectivePrice * nextQty),
    availableStock: fb ? fb.availableStock : 100,
  };

  memoryCartMap.set(lineKey, line);
  return getMemoryCartSummary(true);
}

export async function updateCartItem(itemId: string, quantity: number) {
  const bucketKey = await getMemoryBucketKey(false);
  const memoryCartMap = getBucketMap(bucketKey);
  // Sync memoryCartMap
  for (const [key, line] of memoryCartMap.entries()) {
    if (line.id === itemId || key === itemId || line.variantId === itemId) {
      if (quantity <= 0) {
        memoryCartMap.delete(key);
      } else {
        line.quantity = quantity;
        line.totalPrice = round2(line.unitPrice * quantity);
        memoryCartMap.set(key, line);
      }
    }
  }

  try {
    const cart = await findCartRow(false);
    if (cart) {
      const [item] = await db
        .select({
          id: cartItems.id,
          variantId: cartItems.variantId,
          unitPrice: productVariants.sellingPrice,
          availableStock: inventory.availableStock,
        })
        .from(cartItems)
        .innerJoin(productVariants, eq(productVariants.id, cartItems.variantId))
        .leftJoin(inventory, eq(inventory.variantId, cartItems.variantId))
        .where(and(eq(cartItems.id, itemId), eq(cartItems.cartId, cart.id)))
        .limit(1);

      if (item) {
        if (quantity === 0) {
          await db.delete(cartItems).where(eq(cartItems.id, itemId)).catch(() => undefined);
        } else {
          const unitPrice = toNumber(item.unitPrice);
          await db
            .update(cartItems)
            .set({
              quantity,
              unitPrice: String(unitPrice),
              totalPrice: String(round2(unitPrice * quantity)),
              updatedAt: new Date(),
            })
            .where(eq(cartItems.id, itemId))
            .catch(() => undefined);
        }
      }
    }
  } catch (err) {
    console.warn("updateCartItem db warning:", err);
  }

  return getCartSummary(false);
}

export async function removeCartItem(itemId: string) {
  const bucketKey = await getMemoryBucketKey(false);
  const memoryCartMap = getBucketMap(bucketKey);
  for (const [key, line] of memoryCartMap.entries()) {
    if (line.id === itemId || key === itemId || line.variantId === itemId) {
      memoryCartMap.delete(key);
    }
  }

  try {
    const cart = await findCartRow(false);
    if (cart) {
      await db.delete(cartItems).where(and(eq(cartItems.id, itemId), eq(cartItems.cartId, cart.id))).catch(() => undefined);
    }
  } catch (err) {
    console.warn("removeCartItem db warning:", err);
  }

  return getCartSummary(false);
}

export async function clearCart() {
  const bucketKey = await getMemoryBucketKey(false);
  getBucketMap(bucketKey).clear();
  memoryCouponBuckets.delete(bucketKey);
  try {
    const cart = await findCartRow(false);
    if (cart) {
      await db.delete(cartItems).where(eq(cartItems.cartId, cart.id)).catch(() => undefined);
      await db.update(carts).set({ couponCode: null }).where(eq(carts.id, cart.id)).catch(() => undefined);
    }
  } catch (err) {
    console.warn("clearCart db warning:", err);
  }
  return getCartSummary(false);
}

export async function applyCouponToCart(code: string) {
  const summary = await getCartSummary(true);
  if (summary.items.length === 0) throw new ApiError("Your cart is empty", 400, "CART_EMPTY");
  const session = await getSession().catch(() => null);
  const coupon = await validateCoupon(code, summary.totals.subtotal, {
    profileId: session?.id ?? null,
    phone: session?.phone ?? null,
    items: summary.items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
  });
  const bucketKey = await getMemoryBucketKey(true);
  memoryCouponBuckets.set(bucketKey, coupon);
  try {
    if (isUuid(summary.cartId)) {
      await db.update(carts).set({ couponCode: coupon.couponCode }).where(eq(carts.id, summary.cartId));
    }
  } catch (err) {
    console.warn("applyCouponToCart db error:", err);
  }
  return getCartSummary(false);
}

export async function removeCouponFromCart() {
  const bucketKey = await getMemoryBucketKey(false);
  memoryCouponBuckets.delete(bucketKey);
  try {
    const cart = await findCartRow(false);
    if (cart) {
      await db.update(carts).set({ couponCode: null }).where(eq(carts.id, cart.id));
    }
  } catch (err) {
    console.warn("removeCouponFromCart db error:", err);
  }
  return getCartSummary(false);
}

/** Merge an anonymous cart into the authenticated customer's cart after login. */
export async function mergeGuestCart(profileId: string, guestToken: string | null) {
  if (!guestToken) return;
  const [guestCart] = await db
    .select()
    .from(carts)
    .where(and(eq(carts.guestToken, guestToken), isNull(carts.profileId)))
    .limit(1);
  if (!guestCart) return;

  const [userCart] = await db.select().from(carts).where(eq(carts.profileId, profileId)).limit(1);

  if (!userCart) {
    await db
      .update(carts)
      .set({ profileId, guestToken: null, updatedAt: new Date() })
      .where(eq(carts.id, guestCart.id));
    return;
  }

  const guestLines = await db.select().from(cartItems).where(eq(cartItems.cartId, guestCart.id));
  for (const line of guestLines) {
    await db
      .insert(cartItems)
      .values({
        cartId: userCart.id,
        productId: line.productId,
        variantId: line.variantId,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        totalPrice: line.totalPrice,
      })
      .onConflictDoUpdate({
        target: [cartItems.cartId, cartItems.variantId],
        set: {
          quantity: sql`${cartItems.quantity} + ${line.quantity}`,
          totalPrice: sql`(${cartItems.quantity} + ${line.quantity}) * ${cartItems.unitPrice}`,
          updatedAt: new Date(),
        },
      });
  }
  await db.delete(carts).where(eq(carts.id, guestCart.id));
}
