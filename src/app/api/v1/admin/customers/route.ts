import { count, desc, eq, ne, sql, sum } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { addresses, auditLogs, notifications, orders, profiles, wallets, walletTransactions } from "@/db/schema";
import { ApiError, handle, ok, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { toNumber } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function GET() {
  return handle(async () => {
    await requirePermission("customers.read");

    const customerRows = await db
      .select({
        id: profiles.id,
        name: profiles.fullName,
        phone: profiles.phone,
        email: profiles.email,
        loyaltyTier: profiles.loyaltyTier,
        loyaltyPoints: profiles.loyaltyPoints,
        createdAt: profiles.createdAt,
        walletBalance: wallets.balance,
      })
      .from(profiles)
      .leftJoin(wallets, eq(wallets.profileId, profiles.id))
      .where(eq(profiles.role, "customer"))
      .orderBy(desc(profiles.createdAt));

    const orderStats = await db
      .select({
        profileId: orders.profileId,
        ordersCount: count(),
        totalSpent: sum(orders.grandTotal),
      })
      .from(orders)
      .where(ne(orders.orderStatus, "cancelled"))
      .groupBy(orders.profileId);

    const addrRows = await db
      .select({
        profileId: addresses.profileId,
        area: addresses.area,
        city: addresses.city,
      })
      .from(addresses);

    const orderMap = new Map(orderStats.map((o) => [o.profileId, o]));
    const addrMap = new Map<string, string>();
    for (const a of addrRows) {
      if (!addrMap.has(a.profileId)) {
        addrMap.set(a.profileId, `${a.area}, ${a.city}`);
      }
    }

    const enriched = customerRows.map((c) => {
      const stats = orderMap.get(c.id);
      return {
        id: c.id,
        name: c.name,
        phone: c.phone,
        email: c.email || "—",
        area: addrMap.get(c.id) || "Chennai",
        ordersCount: Number(stats?.ordersCount ?? 0),
        totalSpent: toNumber(stats?.totalSpent ?? 0),
        walletBalance: toNumber(c.walletBalance ?? 0),
        loyaltyTier: c.loyaltyTier,
        joinedDate: c.createdAt.toISOString().split("T")[0],
      };
    });

    const totalWallet = enriched.reduce((s, c) => s + c.walletBalance, 0);
    const vipCount = enriched.filter((c) => c.loyaltyTier === "Platinum" || c.loyaltyTier === "Gold").length;
    const avgLtv = enriched.length > 0 ? Math.round(enriched.reduce((s, c) => s + c.totalSpent, 0) / enriched.length) : 0;

    return ok({
      customers: enriched,
      summary: {
        totalCustomers: enriched.length,
        totalWalletBalance: totalWallet,
        vipCount,
        avgLtv,
      },
    });
  });
}

const walletAdjustSchema = z.object({
  profileId: z.string().uuid(),
  type: z.enum(["credit", "debit"]),
  amount: z.coerce.number().positive().max(100000),
  note: z.string().trim().min(2).max(200),
});

export async function POST(request: Request) {
  return handle(async () => {
    const session = await requirePermission("orders.update");
    const payload = await parseBody(request, walletAdjustSchema);

    const updatedBalance = await db.transaction(async (tx) => {
      let [wallet] = await tx.select().from(wallets).where(eq(wallets.profileId, payload.profileId)).limit(1);
      if (!wallet) {
        [wallet] = await tx.insert(wallets).values({ profileId: payload.profileId, balance: "0" }).returning();
      }

      const current = toNumber(wallet.balance);
      if (payload.type === "debit" && current < payload.amount) {
        throw new ApiError("Cannot debit more than current wallet balance", 409, "INSUFFICIENT_BALANCE");
      }

      const delta = payload.type === "credit" ? payload.amount : -payload.amount;
      const [updated] = await tx
        .update(wallets)
        .set({
          balance: sql`greatest(0, ${wallets.balance} + ${delta.toFixed(2)})`,
          updatedAt: new Date(),
        })
        .where(eq(wallets.id, wallet.id))
        .returning();

      await tx.insert(walletTransactions).values({
        walletId: wallet.id,
        amount: payload.amount.toFixed(2),
        type: payload.type,
        narration: payload.note,
      });

      await tx.insert(notifications).values({
        profileId: payload.profileId,
        title: `Wallet ${payload.type === "credit" ? "credited" : "debited"}: ₹${payload.amount.toFixed(2)}`,
        message: payload.note,
        notificationType: "system",
      });

      await tx
        .insert(auditLogs)
        .values({
          actorId: session.id.length === 36 ? session.id : null,
          action: `wallet.${payload.type}`,
          entity: "wallet",
          entityId: payload.profileId,
          metadata: { amount: payload.amount, note: payload.note },
        })
        .catch(() => undefined);

      return toNumber(updated.balance);
    });

    return ok({ profileId: payload.profileId, walletBalance: updatedBalance });
  });
}
