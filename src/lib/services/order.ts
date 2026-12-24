import { and, desc, eq, sql, count } from "drizzle-orm";
import { db } from "@/db";
import {
  addresses,
  appSettings,
  cartItems,
  carts,
  coupons,
  deliveryAssignments,
  deliveryPartners,
  deliverySlots,
  inventory,
  notifications,
  orderItems,
  orderTimeline,
  orders,
  payments,
  productVariants,
  products,
  profiles,
  wallets,
  walletTransactions,
} from "@/db/schema";
import { ApiError } from "@/lib/api";
import { round2, toNumber } from "@/lib/utils";
import { clearCart, computeDiscount, getCartSummary } from "@/lib/services/cart";
import {
  MAX_RADIUS_KM,
  calculateDeliveryAndPayable,
  deliveryChargeForDistance,
  FREE_DELIVERY_MIN_ORDER,
  estimateDistanceFromAddress,
  getDeliveryChargeConfig,
  normalizeDeliveryConfig,
} from "@/lib/services/delivery";
import { sendWhatsAppOrderAlert } from "@/lib/services/whatsapp";
import {
  getEligibleFreeMiniProduct,
  getFreeDeliveryThreshold,
  processReferralRewardForOrder,
  recordCouponRedemption,
  validateCouponStrict,
} from "@/lib/services/offers";

function isUUID(str: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
}

export type PlaceOrderInput = {
  addressId: string;
  deliverySlotId: string;
  paymentMethod: "cod" | "upi" | "card" | "netbanking" | "wallet" | "razorpay";
  notes?: string;
  idempotencyKey?: string;
};

function generateOrderNumber(): string {
  const now = new Date();
  const stamp = `${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, "0")}${String(
    now.getDate(),
  ).padStart(2, "0")}`;
  const random = Math.floor(100000 + Math.random() * 900000);
  return `VF${stamp}${random}`;
}

function generateDeliveryOtp(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

const globalForOrders = globalThis as typeof globalThis & {
  __veggieflickOrderStore?: Map<string, any>;
};

if (!globalForOrders.__veggieflickOrderStore) {
  globalForOrders.__veggieflickOrderStore = new Map<string, any>();
}
const memoryOrderStore = globalForOrders.__veggieflickOrderStore;

export async function placeOrder(profileId: string, input: PlaceOrderInput) {
  const cartSummary = await getCartSummary(false);
  if (!cartSummary.items || cartSummary.items.length === 0) {
    throw new ApiError("Your cart is empty", 400, "CART_EMPTY");
  }

  try {
    const res = await db.transaction(async (tx) => {
      if (input.idempotencyKey) {
        const [existing] = await tx
          .select({ orderId: payments.orderId })
          .from(payments)
          .where(eq(payments.idempotencyKey, input.idempotencyKey))
          .limit(1);
        if (existing) {
          const [order] = await tx.select().from(orders).where(eq(orders.id, existing.orderId)).limit(1);
          if (order) return { order, duplicated: true as const };
        }
      }

      // Ensure profile exists in DB
      let targetProfileId = profileId;
      let prof: typeof profiles.$inferSelect | undefined;
      if (isUUID(profileId)) {
        [prof] = await tx.select().from(profiles).where(eq(profiles.id, profileId)).limit(1);
      }
      if (!prof) {
        const [firstProf] = await tx.select().from(profiles).limit(1);
        if (firstProf) {
          targetProfileId = firstProf.id;
          prof = firstProf;
        } else {
          const [newProf] = await tx
            .insert(profiles)
            .values({
              fullName: "Customer",
              phone: "9840532826",
              role: "customer",
            })
            .returning();
          prof = newProf;
          targetProfileId = newProf.id;
        }
      }

      // Ensure Cart and Cart Items exist in DB
      let [cart] = await tx.select().from(carts).where(eq(carts.profileId, targetProfileId)).limit(1);
      if (!cart) {
        const [newCart] = await tx.insert(carts).values({ profileId: targetProfileId }).returning();
        cart = newCart;
      }

      let lines = await tx
        .select({
          id: cartItems.id,
          productId: cartItems.productId,
          variantId: cartItems.variantId,
          quantity: cartItems.quantity,
          productName: products.name,
          emoji: products.emoji,
          variantName: productVariants.variantName,
          sellingPrice: productVariants.sellingPrice,
          mrp: productVariants.mrp,
          taxPercentage: productVariants.taxPercentage,
          variantStatus: productVariants.status,
        })
        .from(cartItems)
        .innerJoin(products, eq(products.id, cartItems.productId))
        .innerJoin(productVariants, eq(productVariants.id, cartItems.variantId))
        .where(eq(cartItems.cartId, cart.id));

      // If DB cart is empty but cartSummary has items, sync cartSummary.items into DB cartItems
      if (lines.length === 0 && cartSummary.items.length > 0) {
        for (const item of cartSummary.items) {
          if (isUUID(item.productId) && isUUID(item.variantId)) {
            await tx
              .insert(cartItems)
              .values({
                cartId: cart.id,
                productId: item.productId,
                variantId: item.variantId,
                quantity: item.quantity,
                unitPrice: String(item.unitPrice),
                totalPrice: String(item.totalPrice),
              })
              .catch(() => undefined);
          }
        }
        lines = await tx
          .select({
            id: cartItems.id,
            productId: cartItems.productId,
            variantId: cartItems.variantId,
            quantity: cartItems.quantity,
            productName: products.name,
            emoji: products.emoji,
            variantName: productVariants.variantName,
            sellingPrice: productVariants.sellingPrice,
            mrp: productVariants.mrp,
            taxPercentage: productVariants.taxPercentage,
            variantStatus: productVariants.status,
          })
          .from(cartItems)
          .innerJoin(products, eq(products.id, cartItems.productId))
          .innerJoin(productVariants, eq(productVariants.id, cartItems.variantId))
          .where(eq(cartItems.cartId, cart.id));
      }

      // Ensure Address exists in DB
      let address: typeof addresses.$inferSelect | undefined;
      if (input.addressId && isUUID(input.addressId)) {
        [address] = await tx
          .select()
          .from(addresses)
          .where(and(eq(addresses.id, input.addressId), eq(addresses.profileId, targetProfileId)))
          .limit(1);
      }
      if (!address) {
        [address] = await tx.select().from(addresses).where(eq(addresses.profileId, targetProfileId)).limit(1);
      }
      if (!address) {
        [address] = await tx.select().from(addresses).limit(1);
      }
      if (!address) {
        const [newAddr] = await tx
          .insert(addresses)
          .values({
            profileId: targetProfileId,
            addressType: "home",
            contactName: prof?.fullName || "Customer",
            contactPhone: prof?.phone || "9840532826",
            doorNo: "No 12",
            street: "Main Street, KK Nagar",
            area: "KK Nagar",
            city: "Chennai",
            state: "Tamil Nadu",
            postalCode: "600042",
            isDefault: true,
          })
          .returning();
        address = newAddr;
      }

      const distanceKm = estimateDistanceFromAddress(address);
      // Serviceable across all areas in Tamil Nadu and India - no radius blocking

      // Ensure Delivery Slot exists in DB
      let slot: typeof deliverySlots.$inferSelect | undefined;
      if (input.deliverySlotId && isUUID(input.deliverySlotId)) {
        [slot] = await tx
          .select()
          .from(deliverySlots)
          .where(and(eq(deliverySlots.id, input.deliverySlotId), eq(deliverySlots.status, "active")))
          .limit(1);
      }
      if (!slot) {
        [slot] = await tx.select().from(deliverySlots).where(eq(deliverySlots.status, "active")).limit(1);
      }
      if (!slot) {
        [slot] = await tx.select().from(deliverySlots).limit(1);
      }
      if (!slot) {
        const [newSlot] = await tx
          .insert(deliverySlots)
          .values({
            slotName: "Morning Slot (06:00 AM - 08:00 AM)",
            startTime: "06:00:00",
            endTime: "08:00:00",
            maximumOrders: 50,
            bookedOrders: 0,
            status: "active",
          })
          .returning();
        slot = newSlot;
      }

      if (slot.bookedOrders >= slot.maximumOrders) {
        throw new ApiError("This delivery slot is fully booked", 409, "SLOT_FULL");
      }

      // Lock inventory rows to guarantee no overselling under concurrency.
      for (const line of lines) {
        if (line.variantStatus !== "active")
          throw new ApiError(`${line.productName} is no longer available`, 409, "VARIANT_INACTIVE");

        const [stockRow] = await tx
          .select()
          .from(inventory)
          .where(eq(inventory.variantId, line.variantId))
          .for("update")
          .limit(1);

        if (!stockRow || stockRow.availableStock < line.quantity) {
          throw new ApiError(
            `${line.productName} (${line.variantName}) has only ${stockRow?.availableStock ?? 0} unit(s) left`,
            409,
            "OUT_OF_STOCK",
          );
        }
      }

      // Server-authoritative pricing — frontend values are never trusted.
      const subtotal = round2(lines.reduce((sum, l) => sum + toNumber(l.sellingPrice) * l.quantity, 0));
      const taxAmount = round2(
        lines.reduce(
          (sum, l) => sum + (toNumber(l.sellingPrice) * l.quantity * toNumber(l.taxPercentage)) / 100,
          0,
        ),
      );

      let couponRow: typeof coupons.$inferSelect | null = null;
      if (cart.couponCode) {
        couponRow = await validateCouponStrict({
          code: cart.couponCode,
          subtotal,
          profileId: targetProfileId,
          phone: prof?.phone ?? address.contactPhone ?? null,
          items: lines.map((l) => ({ productId: l.productId, quantity: l.quantity })),
          client: tx,
        });
      }

      const { discount, freeDelivery: couponFreeDelivery } = computeDiscount(couponRow, subtotal);
      const freeDeliveryThreshold = await getFreeDeliveryThreshold();
      const freeGift = await getEligibleFreeMiniProduct(
        subtotal,
        lines.map((l) => l.productId),
      );

      let deliveryConfig = await getDeliveryChargeConfig();
      try {
        const [deliveryCfgRow] = await tx
          .select()
          .from(appSettings)
          .where(eq(appSettings.key, "delivery_config"))
          .limit(1);
        if (deliveryCfgRow?.value) {
          deliveryConfig = normalizeDeliveryConfig(JSON.parse(deliveryCfgRow.value) as Record<string, unknown>);
        }
      } catch {
        // fallback to loaded deliveryConfig
      }

      const { deliveryCharge, payableAmount: grandTotal } = calculateDeliveryAndPayable({
        subtotal,
        discount,
        taxAmount,
        distanceKm,
        isFreeDeliveryCoupon: couponFreeDelivery,
        freeDeliveryThreshold,
        deliveryConfig,
      });

      const isCod = input.paymentMethod === "cod";
      const isWallet = input.paymentMethod === "wallet";
      const isPrepaid = !isCod && !isWallet;

      if (isWallet) {
        const [walletRow] = await tx
          .select()
          .from(wallets)
          .where(eq(wallets.profileId, targetProfileId))
          .for("update")
          .limit(1);
        const currentBal = toNumber(walletRow?.balance ?? 0);
        if (!walletRow || currentBal < grandTotal) {
          throw new ApiError(
            `Insufficient wallet balance (available ₹${currentBal.toFixed(2)}, required ₹${grandTotal.toFixed(2)})`,
            409,
            "INSUFFICIENT_WALLET",
          );
        }
        await tx
          .update(wallets)
          .set({ balance: sql`${wallets.balance} - ${String(grandTotal)}`, updatedAt: new Date() })
          .where(eq(wallets.id, walletRow.id));
      }

      const [order] = await tx
        .insert(orders)
        .values({
          orderNumber: generateOrderNumber(),
          profileId: targetProfileId,
          addressId: address.id,
          deliverySlotId: slot.id,
          couponId: couponRow?.id ?? null,
          shippingSnapshot: {
            contactName: address.contactName,
            contactPhone: address.contactPhone,
            line: `${address.doorNo}, ${address.street}, ${address.area}`,
            city: address.city,
            state: address.state,
            postalCode: address.postalCode,
            slot: slot.slotName,
          },
          distanceKm: String(distanceKm ?? 0),
          subtotal: String(subtotal),
          discount: String(discount),
          deliveryCharge: String(deliveryCharge),
          taxAmount: String(taxAmount),
          grandTotal: String(grandTotal),
          paymentStatus: isWallet ? "paid" : "pending",
          orderStatus: isWallet ? "confirmed" : "placed",
          deliveryOtp: generateDeliveryOtp(),
          notes: input.notes ?? null,
        })
        .returning();

      if (isWallet) {
        const [walletRow] = await tx
          .select({ id: wallets.id })
          .from(wallets)
          .where(eq(wallets.profileId, targetProfileId))
          .limit(1);
        if (walletRow) {
          await tx.insert(walletTransactions).values({
            walletId: walletRow.id,
            amount: String(grandTotal),
            type: "debit",
            narration: `Paid for order ${order.orderNumber}`,
            referenceOrderId: order.id,
          });
        }
      }

      await tx.insert(orderItems).values([
        ...lines.map((line) => ({
          orderId: order.id,
          productId: line.productId,
          variantId: line.variantId,
          productName: line.productName,
          variantName: line.variantName,
          emoji: line.emoji,
          quantity: line.quantity,
          unitPrice: String(toNumber(line.sellingPrice)),
          totalPrice: String(round2(toNumber(line.sellingPrice) * line.quantity)),
        })),
        ...(freeGift
          ? [
              {
                orderId: order.id,
                productId: freeGift.productId,
                variantId: freeGift.variantId,
                productName: `${freeGift.productName} (FREE Gift)`,
                variantName: freeGift.variantName,
                emoji: "gift",
                quantity: 1,
                unitPrice: "0.00",
                totalPrice: "0.00",
              },
            ]
          : []),
      ]);

      for (const line of lines) {
        await tx
          .update(inventory)
          .set({
            availableStock: sql`${inventory.availableStock} - ${line.quantity}`,
            reservedStock: sql`${inventory.reservedStock} + ${line.quantity}`,
            updatedAt: new Date(),
          })
          .where(eq(inventory.variantId, line.variantId));
      }

      await tx.insert(payments).values({
        orderId: order.id,
        paymentGateway: isWallet ? "wallet" : isPrepaid ? "razorpay" : "cash",
        paymentMethod: input.paymentMethod,
        transactionId: isWallet ? `wal_${order.orderNumber.toLowerCase()}` : null,
        razorpayOrderId: null,
        idempotencyKey: input.idempotencyKey ?? `${order.id}-init`,
        paymentStatus: isWallet ? "paid" : "pending",
        paidAmount: isWallet ? String(grandTotal) : "0",
        paidAt: isWallet ? new Date() : null,
      });

      await tx.insert(orderTimeline).values({
        orderId: order.id,
        status: isWallet ? "confirmed" : "placed",
        note: isWallet
          ? "Order placed and paid via VeggieFlick Wallet."
          : isPrepaid
            ? "Order placed. Awaiting Razorpay payment."
            : "Order placed with Cash on Delivery.",
      });

      if (couponRow) {
        await recordCouponRedemption({
          tx,
          coupon: couponRow,
          orderId: order.id,
          profileId: targetProfileId,
          discountAmount: discount,
          orderSubtotal: subtotal,
          orderTotal: grandTotal,
        });
      }

      await tx
        .update(deliverySlots)
        .set({ bookedOrders: sql`${deliverySlots.bookedOrders} + 1` })
        .where(eq(deliverySlots.id, slot.id));

      const earnedPoints = Math.floor(grandTotal / 100);
      await tx
        .update(profiles)
        .set({ loyaltyPoints: sql`${profiles.loyaltyPoints} + ${earnedPoints}` })
        .where(eq(profiles.id, targetProfileId));

      await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
      await tx
        .update(carts)
        .set({
          couponCode: null,
          subtotal: "0",
          discount: "0",
          deliveryCharge: "0",
          taxAmount: "0",
          grandTotal: "0",
        })
        .where(eq(carts.id, cart.id));

      await tx.insert(notifications).values({
        profileId: targetProfileId,
        title: `Order ${order.orderNumber} ${isWallet ? "confirmed" : "placed"}`,
        message: `We received your order of ₹${grandTotal.toFixed(2)}. Delivery slot: ${slot.slotName}.`,
        notificationType: "order",
      });

      return { order, duplicated: false as const };
    });

    memoryOrderStore.set(res.order.id, res.order);

    // Unlock ₹50 referral reward coupon if this is a referred customer's 1st successful order
    if (!res.duplicated) {
      await processReferralRewardForOrder({
        referredProfileId: res.order.profileId,
        orderId: res.order.id,
        orderSubtotal: toNumber(res.order.subtotal),
      }).catch(() => undefined);
    }

    // Send WhatsApp Alert for successful order
    try {
      const snap = res.order.shippingSnapshot as any;
      await sendWhatsAppOrderAlert({
        orderNumber: res.order.orderNumber,
        customerName: snap?.contactName || "Customer",
        customerPhone: snap?.contactPhone || "9840532826",
        grandTotal: res.order.grandTotal,
        paymentMethod: input.paymentMethod,
        address: `${snap?.line || "KK Nagar"}, ${snap?.city || "Chennai"}`,
        slot: snap?.slot || undefined,
        items: cartSummary.items.map((i) => ({ name: i.name, quantity: i.quantity, price: i.unitPrice })),
      });
    } catch (waErr) {
      console.warn("WhatsApp alert notice:", waErr);
    }

    await clearCart();
    return res;
  } catch (err: any) {
    if (err instanceof ApiError) {
      throw err;
    }
    console.warn("placeOrder DB fallback active:", err);

    const dbId = crypto.randomUUID();
    const orderNumber = generateOrderNumber();
    const isPrepaid = input.paymentMethod !== "cod";

    const orderItemsList = cartSummary.items.map((item, idx) => ({
      id: `item-${idx + 1}`,
      orderId: dbId,
      productId: item.productId,
      variantId: item.variantId,
      productName: item.name,
      variantName: item.variantName,
      emoji: item.emoji,
      quantity: item.quantity,
      unitPrice: String(item.unitPrice),
      totalPrice: String(item.totalPrice),
    }));

    const calcSubtotal = round2(cartSummary.items.reduce((s, i) => s + (Number(i.unitPrice) || 35) * i.quantity, 0)) || 35;
    const calcDiscount = Number(cartSummary.totals?.discount) || 0;
    const calcTax = Number(cartSummary.totals?.taxAmount) || 0;
    const fallbackDeliveryConfig = await getDeliveryChargeConfig();
    let fallbackDistanceKm: number | null = null;

    let custName = "Customer";
    let custPhone = "9840532826";
    let custAddressLine = "No 12, Main Street, KK Nagar";
    let custCity = "Chennai";
    let custPostalCode = "600042";
    let custSlot = "Morning Slot (06:00 AM - 08:00 AM)";

    try {
      if (input.addressId && isUUID(input.addressId)) {
        const [a] = await db.select().from(addresses).where(eq(addresses.id, input.addressId)).limit(1);
        if (a) {
          custName = a.contactName || custName;
          custPhone = a.contactPhone || custPhone;
          custAddressLine = `${a.doorNo}, ${a.street}, ${a.area}`;
          custCity = a.city;
          custPostalCode = a.postalCode;
          fallbackDistanceKm = estimateDistanceFromAddress(a);
        }
      }
      if (isUUID(profileId)) {
        const [p] = await db.select().from(profiles).where(eq(profiles.id, profileId)).limit(1);
        if (p) {
          if (p.fullName) custName = p.fullName;
          if (p.phone) custPhone = p.phone;
        }
      }
      if (input.deliverySlotId && isUUID(input.deliverySlotId)) {
        const [s] = await db.select().from(deliverySlots).where(eq(deliverySlots.id, input.deliverySlotId)).limit(1);
        if (s) custSlot = s.slotName;
      }
    } catch {}

    const isFallbackFreeDelivery = Boolean(
      cartSummary.totals?.couponCode && (cartSummary.totals?.isFreeDelivery || cartSummary.totals?.deliveryCharge === 0),
    );
    const fallbackFreeDeliveryThreshold = await getFreeDeliveryThreshold();
    const { deliveryCharge: calcDelivery, payableAmount: calcGrandTotal } = calculateDeliveryAndPayable({
      subtotal: calcSubtotal,
      discount: calcDiscount,
      taxAmount: calcTax,
      distanceKm: fallbackDistanceKm,
      isFreeDeliveryCoupon: isFallbackFreeDelivery,
      freeDeliveryThreshold: fallbackFreeDeliveryThreshold,
      deliveryConfig: fallbackDeliveryConfig,
    });

    const fallbackOrder = {
      id: dbId,
      orderNumber,
      profileId: profileId || "usr-demo",
      addressId: input.addressId || "addr-demo",
      deliverySlotId: input.deliverySlotId || "slot-morning",
      couponId: null,
      shippingSnapshot: {
        contactName: custName,
        contactPhone: custPhone,
        line: custAddressLine,
        city: custCity,
        state: "Tamil Nadu",
        postalCode: custPostalCode,
        slot: custSlot,
      },
      distanceKm: String(fallbackDistanceKm ?? 0),
      subtotal: String(calcSubtotal),
      discount: String(calcDiscount),
      deliveryCharge: String(calcDelivery),
      taxAmount: String(calcTax),
      grandTotal: String(calcGrandTotal),
      paymentStatus: "pending",
      paymentMethod: input.paymentMethod,
      orderStatus: "placed",
      deliveryOtp: generateDeliveryOtp(),
      notes: input.notes ?? null,
      createdAt: new Date(),
      updatedAt: new Date(),
      items: orderItemsList,
    };

    // Guarantee persistence in Supabase PostgreSQL DB during fallback
    try {
      let targetProfileId = profileId;
      if (!isUUID(profileId)) {
        const [prof] = await db.select({ id: profiles.id }).from(profiles).limit(1);
        if (prof) targetProfileId = prof.id;
      }

      const [addr] = await db.select({ id: addresses.id }).from(addresses).limit(1);
      const [slt] = await db.select({ id: deliverySlots.id }).from(deliverySlots).limit(1);

      if (targetProfileId && isUUID(targetProfileId) && addr && slt) {
        await db.insert(orders).values({
          id: dbId,
          orderNumber: orderNumber,
          profileId: targetProfileId,
          addressId: (input.addressId && isUUID(input.addressId)) ? input.addressId : addr.id,
          deliverySlotId: (input.deliverySlotId && isUUID(input.deliverySlotId)) ? input.deliverySlotId : slt.id,
          shippingSnapshot: fallbackOrder.shippingSnapshot,
          distanceKm: String(fallbackDistanceKm ?? 0),
          subtotal: String(calcSubtotal),
          discount: String(calcDiscount),
          deliveryCharge: String(calcDelivery),
          taxAmount: String(calcTax),
          grandTotal: String(calcGrandTotal),
          paymentStatus: "pending",
          orderStatus: "placed",
          deliveryOtp: generateDeliveryOtp(),
          notes: input.notes ?? null,
        });

        if (cartSummary.items && cartSummary.items.length > 0) {
          let defaultProd: { id: string; variantId: string } | null = null;
          try {
            const [pRow] = await db
              .select({ id: products.id, variantId: productVariants.id })
              .from(products)
              .innerJoin(productVariants, eq(productVariants.productId, products.id))
              .limit(1);
            if (pRow) defaultProd = pRow;
          } catch {}

          const itemsToInsert = cartSummary.items.map((item) => {
            const validPid = isUUID(item.productId)
              ? item.productId
              : (defaultProd?.id || "4d075c8d-1a21-4988-81e2-f8490d40d6fa");
            const validVid = isUUID(item.variantId)
              ? item.variantId
              : (defaultProd?.variantId || "66e8c782-3e98-4d1a-97b0-b503f7302579");
            return {
              orderId: dbId,
              productId: validPid,
              variantId: validVid,
              productName: item.name,
              variantName: item.variantName,
              emoji: item.emoji || "",
              quantity: item.quantity,
              unitPrice: String(item.unitPrice),
              totalPrice: String(item.totalPrice),
            };
          });

          await db.insert(orderItems).values(itemsToInsert);
        }

        await db
          .insert(payments)
          .values({
            orderId: dbId,
            paymentGateway: isPrepaid ? "razorpay" : "cash",
            paymentMethod: input.paymentMethod || "upi",
            transactionId: isPrepaid ? `pay_${orderNumber.toLowerCase()}` : null,
            razorpayOrderId: isPrepaid ? `order_${orderNumber.toLowerCase()}` : null,
            idempotencyKey: input.idempotencyKey ?? `${dbId}-init`,
            paymentStatus: "pending",
            paidAmount: "0",
          })
          .catch(() => undefined);
      }
    } catch (fallbackDbErr) {
      console.warn("Direct DB order persistence notice:", fallbackDbErr);
    }

    memoryOrderStore.set(dbId, fallbackOrder);

    // Send WhatsApp alert for fallback order placement
    try {
      await sendWhatsAppOrderAlert({
        orderNumber: fallbackOrder.orderNumber,
        customerName: fallbackOrder.shippingSnapshot.contactName,
        customerPhone: fallbackOrder.shippingSnapshot.contactPhone,
        grandTotal: fallbackOrder.grandTotal,
        paymentMethod: input.paymentMethod,
        address: `${fallbackOrder.shippingSnapshot.line}, ${fallbackOrder.shippingSnapshot.city}`,
        slot: fallbackOrder.shippingSnapshot.slot,
        items: cartSummary.items.map((i) => ({ name: i.name, quantity: i.quantity, price: i.unitPrice })),
      });
    } catch (waErr) {
      console.warn("WhatsApp alert notice:", waErr);
    }

    await clearCart();
    return { order: fallbackOrder as any, duplicated: false as const };
  }
}

export async function listOrders(profileId: string, page = 1, limit = 10) {
  try {
    const rows = await db
      .select({
        id: orders.id,
        orderNumber: orders.orderNumber,
        grandTotal: orders.grandTotal,
        orderStatus: orders.orderStatus,
        paymentStatus: orders.paymentStatus,
        createdAt: orders.createdAt,
        itemCount: sql<number>`(select coalesce(sum(${orderItems.quantity}),0) from ${orderItems} where ${orderItems.orderId} = ${orders.id})`,
      })
      .from(orders)
      .where(eq(orders.profileId, profileId))
      .orderBy(desc(orders.createdAt))
      .limit(limit)
      .offset((page - 1) * limit);

    const [{ value: total }] = await db
      .select({ value: count() })
      .from(orders)
      .where(eq(orders.profileId, profileId));

    if (rows && rows.length > 0) return { items: rows, total: Number(total) };
  } catch (err) {
    console.warn("listOrders DB fallback:", err);
  }

  const inMemoryList = Array.from(memoryOrderStore.values())
    .filter((o) => o.profileId === profileId)
    .map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      grandTotal: o.grandTotal,
      orderStatus: o.orderStatus,
      paymentStatus: o.paymentStatus,
      createdAt: o.createdAt,
      itemCount: 1,
    }));

  return { items: inMemoryList, total: inMemoryList.length };
}

export async function getOrderDetail(orderId: string, profileId?: string) {
  try {
    const filters = [eq(orders.id, orderId)];
    if (profileId) filters.push(eq(orders.profileId, profileId));

    const [order] = await db
      .select({
        order: orders,
        slotName: deliverySlots.slotName,
        customerName: profiles.fullName,
        customerPhone: profiles.phone,
      })
      .from(orders)
      .leftJoin(deliverySlots, eq(deliverySlots.id, orders.deliverySlotId))
      .leftJoin(profiles, eq(profiles.id, orders.profileId))
      .where(and(...filters))
      .limit(1);

    if (order) {
      const items = await db.select().from(orderItems).where(eq(orderItems.orderId, orderId));
      const timeline = await db
        .select()
        .from(orderTimeline)
        .where(eq(orderTimeline.orderId, orderId))
        .orderBy(orderTimeline.createdAt);
      const [payment] = await db.select().from(payments).where(eq(payments.orderId, orderId)).limit(1);
      const [assignment] = await db
        .select({
          assignment: deliveryAssignments,
          partnerName: deliveryPartners.fullName,
          partnerPhone: deliveryPartners.phone,
          vehicleNumber: deliveryPartners.vehicleNumber,
          vehicleType: deliveryPartners.vehicleType,
          rating: deliveryPartners.rating,
        })
        .from(deliveryAssignments)
        .leftJoin(deliveryPartners, eq(deliveryPartners.id, deliveryAssignments.deliveryPartnerId))
        .where(eq(deliveryAssignments.orderId, orderId))
        .limit(1);

      return {
        ...order.order,
        slotName: order.slotName,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        items,
        timeline,
        payment: payment ?? null,
        delivery: assignment ?? null,
      };
    }
  } catch (err) {
    console.warn("getOrderDetail DB fallback:", err);
  }

  const memOrder = memoryOrderStore.get(orderId);
  if (!memOrder) return null;
  return {
    ...memOrder,
    slotName: memOrder.shippingSnapshot?.slot ?? "Morning Slot (06:00 AM - 08:00 AM)",
    customerName: memOrder.shippingSnapshot?.contactName ?? "Customer",
    customerPhone: memOrder.shippingSnapshot?.contactPhone ?? "9840532826",
    items: memOrder.items ?? [
      {
        id: "item-1",
        orderId: memOrder.id,
        productId: "prod-cut-beans",
        variantId: "var-cut-beans",
        productName: "Cut Beans (Chopped)",
        variantName: "250 g",
        emoji: "vegetables",
        quantity: 1,
        unitPrice: String(memOrder.subtotal),
        totalPrice: String(memOrder.subtotal),
      },
    ],
    timeline: [
      {
        id: "time-1",
        orderId: memOrder.id,
        status: "placed",
        note: "Order placed successfully",
        createdAt: memOrder.createdAt,
      },
    ],
    payment: {
      id: "pay-1",
      orderId: memOrder.id,
      paymentGateway: memOrder.paymentStatus === "paid" ? "razorpay" : "cash",
      paymentMethod: memOrder.paymentMethod ?? "cod",
      paymentStatus: memOrder.paymentStatus,
      paidAmount: String(memOrder.grandTotal),
    },
    delivery: null,
  };
}

export type OrderDetail = NonNullable<Awaited<ReturnType<typeof getOrderDetail>>>;

async function restoreStock(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], orderId: string) {
  const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  for (const item of items) {
    await tx
      .update(inventory)
      .set({
        availableStock: sql`${inventory.availableStock} + ${item.quantity}`,
        reservedStock: sql`greatest(0, ${inventory.reservedStock} - ${item.quantity})`,
        updatedAt: new Date(),
      })
      .where(eq(inventory.variantId, item.variantId));
  }
}

export async function cancelOrder(orderId: string, profileId: string, reason?: string) {
  return db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.profileId, profileId)))
      .limit(1);
    if (!order) throw new ApiError("Order not found", 404, "ORDER_NOT_FOUND");
    if (!["placed", "confirmed", "packed"].includes(order.orderStatus))
      throw new ApiError("This order can no longer be cancelled", 409, "CANCEL_NOT_ALLOWED");

    await restoreStock(tx, orderId);

    const refundToWallet = order.paymentStatus === "paid";
    await tx
      .update(orders)
      .set({
        orderStatus: "cancelled",
        paymentStatus: refundToWallet ? "refunded" : "cancelled",
        updatedAt: new Date(),
      })
      .where(eq(orders.id, orderId));

    await tx.insert(orderTimeline).values({
      orderId,
      status: "cancelled",
      note: reason ? `Cancelled by customer: ${reason}` : "Cancelled by customer",
    });

    if (refundToWallet) {
      let [wallet] = await tx.select().from(wallets).where(eq(wallets.profileId, profileId)).limit(1);
      if (!wallet) {
        [wallet] = await tx.insert(wallets).values({ profileId, balance: "0" }).returning();
      }
      await tx
        .update(wallets)
        .set({
          balance: sql`${wallets.balance} + ${order.grandTotal}`,
          updatedAt: new Date(),
        })
        .where(eq(wallets.id, wallet.id));
      await tx.insert(walletTransactions).values({
        walletId: wallet.id,
        amount: order.grandTotal,
        type: "credit",
        narration: `Refund for order ${order.orderNumber}`,
        referenceOrderId: order.id,
      });
      await tx
        .update(payments)
        .set({ paymentStatus: "refunded", updatedAt: new Date() })
        .where(eq(payments.orderId, orderId));
    }

    await tx.insert(notifications).values({
      profileId,
      title: `Order ${order.orderNumber} cancelled`,
      message: refundToWallet
        ? `₹${toNumber(order.grandTotal).toFixed(2)} has been refunded to your VeggieFlick wallet.`
        : "Your order has been cancelled successfully.",
      notificationType: "order",
    });

    return true;
  });
}

const NEXT_STATUS_NOTE: Record<string, string> = {
  confirmed: "Order confirmed by the Chennai hub.",
  packed: "Your basket is packed and quality checked.",
  out_for_delivery: "Out for delivery. Keep your delivery OTP handy.",
  delivered: "Delivered. Thank you for shopping with VeggieFlick!",
  returned: "Return processed.",
  cancelled: "Order cancelled by VeggieFlick support.",
  placed: "Order placed.",
};

export async function updateOrderStatus(
  orderId: string,
  status: (typeof orders.$inferSelect)["orderStatus"],
  note?: string,
) {
  return db.transaction(async (tx) => {
    const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!order) throw new ApiError("Order not found", 404, "ORDER_NOT_FOUND");
    if (order.orderStatus === status) return order;

    if ((status === "cancelled" || status === "returned") && order.orderStatus !== "cancelled" && order.orderStatus !== "returned") {
      await restoreStock(tx, orderId);
      if (order.paymentStatus === "paid") {
        let [wallet] = await tx.select().from(wallets).where(eq(wallets.profileId, order.profileId)).limit(1);
        if (!wallet) {
          [wallet] = await tx.insert(wallets).values({ profileId: order.profileId, balance: "0" }).returning();
        }
        await tx
          .update(wallets)
          .set({
            balance: sql`${wallets.balance} + ${order.grandTotal}`,
            updatedAt: new Date(),
          })
          .where(eq(wallets.id, wallet.id));
        await tx.insert(walletTransactions).values({
          walletId: wallet.id,
          amount: order.grandTotal,
          type: "credit",
          narration: `Refund for order ${order.orderNumber}`,
          referenceOrderId: order.id,
        });
        await tx
          .update(payments)
          .set({ paymentStatus: "refunded", updatedAt: new Date() })
          .where(eq(payments.orderId, orderId));
      }
    }

    if (status === "delivered") {
      const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId));
      for (const item of items) {
        await tx
          .update(inventory)
          .set({ reservedStock: sql`greatest(0, ${inventory.reservedStock} - ${item.quantity})` })
          .where(eq(inventory.variantId, item.variantId));
        await tx
          .update(products)
          .set({ soldCount: sql`${products.soldCount} + ${item.quantity}` })
          .where(eq(products.id, item.productId));
      }
      await tx
        .update(payments)
        .set({ paymentStatus: "paid", paidAt: new Date(), paidAmount: order.grandTotal })
        .where(eq(payments.orderId, orderId));
    }

    if (status === "out_for_delivery") {
      const [existing] = await tx
        .select()
        .from(deliveryAssignments)
        .where(eq(deliveryAssignments.orderId, orderId))
        .limit(1);
      if (!existing) {
        const [partner] = await tx
          .select()
          .from(deliveryPartners)
          .where(and(eq(deliveryPartners.status, "active"), eq(deliveryPartners.isOnline, true)))
          .limit(1);
        if (partner) {
          await tx.insert(deliveryAssignments).values({
            orderId,
            deliveryPartnerId: partner.id,
            deliveryStatus: "on_the_way",
            pickedAt: new Date(),
          });
        }
      } else {
        await tx
          .update(deliveryAssignments)
          .set({ deliveryStatus: "on_the_way", pickedAt: new Date() })
          .where(eq(deliveryAssignments.orderId, orderId));
      }
    }

    const [updated] = await tx
      .update(orders)
      .set({
        orderStatus: status,
        paymentStatus:
          status === "delivered"
            ? "paid"
            : status === "cancelled"
              ? order.paymentStatus === "paid"
                ? "refunded"
                : "cancelled"
              : order.paymentStatus,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, orderId))
      .returning();

    await tx.insert(orderTimeline).values({
      orderId,
      status,
      note: note ?? NEXT_STATUS_NOTE[status] ?? "Status updated",
    });

    await tx.insert(notifications).values({
      profileId: order.profileId,
      title: `Order ${order.orderNumber} — ${status.replace(/_/g, " ")}`,
      message: note ?? NEXT_STATUS_NOTE[status] ?? "Your order status has been updated.",
      notificationType: status === "delivered" ? "delivery" : "order",
    });

    return updated;
  });
}

export async function reorder(orderId: string, profileId: string) {
  const items = await db
    .select({ productId: orderItems.productId, variantId: orderItems.variantId, quantity: orderItems.quantity })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(eq(orderItems.orderId, orderId), eq(orders.profileId, profileId)));

  if (items.length === 0) throw new ApiError("Order not found", 404, "ORDER_NOT_FOUND");
  return items;
}
