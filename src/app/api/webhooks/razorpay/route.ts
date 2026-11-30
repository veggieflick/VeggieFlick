import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, auditLogs, orderTimeline, orders, payments } from "@/db/schema";
import { fail, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

type RazorpayEvent = {
  event: string;
  payload?: {
    payment?: {
      entity?: { id?: string; order_id?: string; amount?: number; notes?: { orderId?: string } };
    };
    order?: {
      entity?: { id?: string; amount?: number; amount_paid?: number; notes?: { orderId?: string } };
    };
  };
};

async function getWebhookSecret(): Promise<string | null> {
  const paymentConfig = (globalThis as any).__veggieflickPaymentConfig;
  let secret = (
    process.env.RAZORPAY_WEBHOOK_SECRET ||
    paymentConfig?.webhookSecret ||
    process.env.RAZORPAY_SECRET ||
    paymentConfig?.secret ||
    ""
  ).trim();

  if (!secret) {
    try {
      const rows = await db.select().from(appSettings);
      const map = new Map(rows.map((r) => [r.key, r.value]));
      secret = (map.get("razorpay_webhook_secret") || map.get("razorpay_secret") || "").trim();
    } catch {
      // ignore
    }
  }
  return secret || null;
}

function verifySignature(raw: string, signature: string | null, secret: string | null): boolean {
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret).update(raw).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature.trim());
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const raw = await request.text();
  const signature = request.headers.get("x-razorpay-signature");
  const secret = await getWebhookSecret();

  if (!verifySignature(raw, signature, secret)) {
    return fail("Invalid webhook signature", 401, "INVALID_SIGNATURE");
  }

  let event: RazorpayEvent;
  try {
    event = JSON.parse(raw) as RazorpayEvent;
  } catch {
    return fail("Invalid webhook payload", 400, "INVALID_JSON");
  }

  const isPaidEvent = event.event === "payment.captured" || event.event === "order.paid";
  const isFailedEvent = event.event === "payment.failed";
  if (!isPaidEvent && !isFailedEvent) {
    return ok({ ignored: true, event: event.event });
  }

  const paymentEntity = event.payload?.payment?.entity;
  const orderEntity = event.payload?.order?.entity;
  const razorpayOrderId = paymentEntity?.order_id || orderEntity?.id || null;
  let internalOrderId = paymentEntity?.notes?.orderId || orderEntity?.notes?.orderId || null;

  if (!internalOrderId && razorpayOrderId) {
    const [matchedPayment] = await db
      .select({ orderId: payments.orderId })
      .from(payments)
      .where(eq(payments.razorpayOrderId, razorpayOrderId))
      .limit(1);
    internalOrderId = matchedPayment?.orderId ?? null;
  }

  if (!internalOrderId) {
    return ok({ ignored: true, reason: "order_reference_missing" });
  }

  const [existingOrder] = await db
    .select({ id: orders.id, paymentStatus: orders.paymentStatus, grandTotal: orders.grandTotal })
    .from(orders)
    .where(eq(orders.id, internalOrderId))
    .limit(1);

  if (!existingOrder) {
    return ok({ ignored: true, reason: "order_not_found" });
  }

  // Never allow a delayed payment.failed webhook to overwrite an already captured/paid order.
  if (isFailedEvent && existingOrder.paymentStatus === "paid") {
    await db.insert(auditLogs).values({
      action: `webhook.${event.event}.skipped_already_paid`,
      entity: "payment",
      entityId: internalOrderId,
      metadata: { paid: true, skippedFailedOverride: true },
    });
    return ok({ received: true, alreadyPaid: true });
  }

  const amountPaise =
    paymentEntity?.amount ?? orderEntity?.amount_paid ?? orderEntity?.amount ?? Math.round(Number(existingOrder.grandTotal) * 100);
  const transactionId = paymentEntity?.id ?? null;

  if (isPaidEvent) {
    await db
      .update(payments)
      .set({
        paymentStatus: "paid",
        ...(transactionId ? { transactionId } : {}),
        ...(razorpayOrderId ? { razorpayOrderId } : {}),
        paidAmount: String(amountPaise / 100),
        paidAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(payments.orderId, internalOrderId));

    await db
      .update(orders)
      .set({
        paymentStatus: "paid",
        orderStatus: "confirmed",
        updatedAt: new Date(),
      })
      .where(eq(orders.id, internalOrderId));

    if (existingOrder.paymentStatus !== "paid") {
      await db.insert(orderTimeline).values({
        orderId: internalOrderId,
        status: "confirmed",
        note: `Payment confirmed via Razorpay webhook (${event.event}).`,
      });
    }
  } else if (isFailedEvent) {
    await db
      .update(payments)
      .set({
        paymentStatus: "failed",
        ...(transactionId ? { transactionId } : {}),
        ...(razorpayOrderId ? { razorpayOrderId } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(payments.orderId, internalOrderId), ne(payments.paymentStatus, "paid")));

    await db
      .update(orders)
      .set({
        paymentStatus: "failed",
        updatedAt: new Date(),
      })
      .where(and(eq(orders.id, internalOrderId), ne(orders.paymentStatus, "paid")));
  }

  await db.insert(auditLogs).values({
    action: `webhook.${event.event}`,
    entity: "payment",
    entityId: internalOrderId,
    metadata: { paid: isPaidEvent, razorpayOrderId, transactionId },
  });

  return ok({ received: true, paid: isPaidEvent });
}
