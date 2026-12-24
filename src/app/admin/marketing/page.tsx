"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Megaphone,
  Ticket,
  Plus,
  Send,
  Sparkles,
  TrendingUp,
  Copy,
  ToggleLeft,
  ToggleRight,
  Gift,
  Loader2,
} from "lucide-react";
import { formatINR } from "@/lib/utils";
import { useApp } from "@/components/providers";

type DbCoupon = {
  id: string;
  couponCode: string;
  title: string;
  discountType: "percentage" | "fixed_amount" | "free_delivery";
  discountValue: string;
  minimumOrderAmount: string;
  maximumDiscount: string | null;
  usedCount: number;
  usageLimit: number;
  expiryDate: string;
  status: "active" | "inactive" | "draft" | "deleted";
};

type Campaign = {
  id: string;
  title: string;
  targetAudience: string;
  sentAt: string;
  deliveredCount: number;
  convertedCount: number;
};

export default function AdminMarketingPage() {
  const { notify } = useApp();
  const [promos, setPromos] = useState<DbCoupon[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [isAddingPromo, setIsAddingPromo] = useState(false);
  const [newCode, setNewCode] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newType, setNewType] = useState<"fixed_amount" | "percentage" | "free_delivery">("fixed_amount");
  const [newValue, setNewValue] = useState(50);
  const [newMinOrder, setNewMinOrder] = useState(299);
  const [newMaxUses, setNewMaxUses] = useState(500);

  const [broadcastTitle, setBroadcastTitle] = useState("");
  const [broadcastBody, setBroadcastBody] = useState("");
  const [broadcastTarget, setBroadcastTarget] = useState("All Active Customers (Chennai)");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [couponRes, campRes] = await Promise.all([
        fetch("/api/v1/admin/coupons", { cache: "no-store" }),
        fetch("/api/v1/admin/broadcast", { cache: "no-store" }),
      ]);
      const couponJson = await couponRes.json();
      const campJson = await campRes.json();
      if (couponJson?.success && Array.isArray(couponJson.data)) {
        setPromos(couponJson.data as DbCoupon[]);
      }
      if (campJson?.success && Array.isArray(campJson.data)) {
        setCampaigns(campJson.data as Campaign[]);
      }
    } catch {
      notify("Failed to load coupons from database", "error");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  const handleTogglePromo = async (promo: DbCoupon) => {
    const nextStatus = promo.status === "active" ? "inactive" : "active";
    try {
      const res = await fetch("/api/v1/admin/coupons", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: promo.id, status: nextStatus }),
      });
      const json = await res.json();
      if (json?.success) {
        setPromos((prev) => prev.map((p) => (p.id === promo.id ? { ...p, status: nextStatus } : p)));
        notify(`Promo ${promo.couponCode} marked ${nextStatus}!`);
      } else {
        notify(json?.error?.message || "Failed to update promo", "error");
      }
    } catch {
      notify("Network error updating promo", "error");
    }
  };

  const handleCreatePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCode.trim()) return;
    setBusy(true);
    try {
      const res = await fetch("/api/v1/admin/coupons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          couponCode: newCode.toUpperCase().trim(),
          title: newTitle.trim() || `${newCode.toUpperCase().trim()} Special Offer`,
          discountType: newType,
          discountValue: newType === "free_delivery" ? 0 : Number(newValue),
          minimumOrderAmount: Number(newMinOrder),
          usageLimit: Number(newMaxUses),
          expiryDays: 60,
        }),
      });
      const json = await res.json();
      setBusy(false);
      if (!json?.success) {
        notify(json?.error?.message || "Could not create coupon", "error");
        return;
      }
      setIsAddingPromo(false);
      setNewCode("");
      setNewTitle("");
      notify(`Coupon ${json.data.couponCode} saved to PostgreSQL!`);
      void load();
    } catch {
      setBusy(false);
      notify("Network error creating coupon", "error");
    }
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastTitle || !broadcastBody) return;
    setBusy(true);
    try {
      const res = await fetch("/api/v1/admin/broadcast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: broadcastTitle,
          message: broadcastBody,
          targetAudience: broadcastTarget,
        }),
      });
      const json = await res.json();
      setBusy(false);
      if (!json?.success) {
        notify(json?.error?.message || "Failed to send broadcast", "error");
        return;
      }
      setBroadcastTitle("");
      setBroadcastBody("");
      notify(`In-app broadcast delivered to ${json.data.deliveredCount} customer(s)!`);
      void load();
    } catch {
      setBusy(false);
      notify("Network error sending broadcast", "error");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Marketing & Coupon Manager</h1>
          <p className="text-sm text-slate-500">
            Create real PostgreSQL discount codes synced to checkout and send live customer notifications.
          </p>
        </div>
        <button
          onClick={() => setIsAddingPromo(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700"
        >
          <Plus size={18} />
          Create Discount Code
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Active Promos</span>
            <Ticket className="h-5 w-5 text-brand-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {promos.filter((p) => p.status === "active").length} Active
          </p>
          <p className="mt-1 text-xs text-emerald-600 font-medium">Synced with checkout</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Total Redemptions</span>
            <Sparkles className="h-5 w-5 text-amber-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {promos.reduce((acc, p) => acc + p.usedCount, 0).toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-medium">Orders with discounts</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Broadcasts Sent</span>
            <TrendingUp className="h-5 w-5 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{campaigns.length}</p>
          <p className="mt-1 text-xs text-emerald-600 font-medium">Persisted in DB</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Referral Reward</span>
            <Gift className="h-5 w-5 text-purple-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">₹50 Coupon</p>
          <a href="/admin/offers" className="mt-1 inline-block text-xs text-brand-700 font-semibold hover:underline">
            Manage all 8 offers →
          </a>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-2 overflow-hidden">
          <div className="border-b border-slate-100 px-6 py-4 flex items-center justify-between">
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <Ticket size={18} className="text-brand-600" /> Active Coupons & Discounts
            </h2>
            <span className="text-xs font-medium text-slate-500">{promos.length} Codes total</span>
          </div>
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-14 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading coupons...
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-6 py-3">Code</th>
                    <th className="px-6 py-3">Type / Value</th>
                    <th className="px-6 py-3">Min Order</th>
                    <th className="px-6 py-3">Usage</th>
                    <th className="px-6 py-3">Expires</th>
                    <th className="px-6 py-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {promos.map((promo) => (
                    <tr key={promo.id} className="hover:bg-slate-50/80 transition">
                      <td className="px-6 py-4 font-mono font-bold text-brand-700 flex items-center gap-2">
                        <span>{promo.couponCode}</span>
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText(promo.couponCode);
                            notify(`Copied ${promo.couponCode}`);
                          }}
                          className="text-slate-400 hover:text-slate-600"
                          title="Copy code"
                        >
                          <Copy size={13} />
                        </button>
                      </td>
                      <td className="px-6 py-4">
                        {promo.discountType === "fixed_amount" && (
                          <span className="font-bold text-slate-900">{formatINR(promo.discountValue)} OFF</span>
                        )}
                        {promo.discountType === "percentage" && (
                          <span className="font-bold text-slate-900">{Number(promo.discountValue)}% OFF</span>
                        )}
                        {promo.discountType === "free_delivery" && (
                          <span className="font-bold text-purple-700">Free Delivery</span>
                        )}
                      </td>
                      <td className="px-6 py-4">{formatINR(promo.minimumOrderAmount)}</td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <div className="w-16 bg-slate-100 h-2 rounded-full overflow-hidden">
                            <div
                              className="bg-brand-600 h-full"
                              style={{ width: `${Math.min(100, (promo.usedCount / Math.max(1, promo.usageLimit)) * 100)}%` }}
                            />
                          </div>
                          <span className="text-xs text-slate-500">
                            {promo.usedCount}/{promo.usageLimit}
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-xs text-slate-500">
                        {String(promo.expiryDate).split("T")[0]}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <button
                          onClick={() => void handleTogglePromo(promo)}
                          className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold ${
                            promo.status === "active"
                              ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                              : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                          }`}
                        >
                          {promo.status === "active" ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}
                          {promo.status === "active" ? "Active" : "Disabled"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3 mb-4">
              <Megaphone className="h-5 w-5 text-brand-600" />
              <h2 className="font-bold text-slate-900">Broadcast Push Alert</h2>
            </div>
            <form onSubmit={handleSendBroadcast} className="space-y-4 text-sm">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Target Segment</label>
                <select
                  value={broadcastTarget}
                  onChange={(e) => setBroadcastTarget(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-800 font-medium focus:border-brand-500 focus:outline-none"
                >
                  <option value="All Active Customers (Chennai)">All Active Customers (Chennai)</option>
                  <option value="Produce Subscribers">Produce Subscribers</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Notification Title</label>
                <input
                  type="text"
                  placeholder="e.g. Fresh Cut Veggies Available!"
                  value={broadcastTitle}
                  onChange={(e) => setBroadcastTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-800 font-medium focus:border-brand-500 focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Message Content</label>
                <textarea
                  rows={3}
                  placeholder="Get 10% off on morning arrivals. Use code VEGGIE10!"
                  value={broadcastBody}
                  onChange={(e) => setBroadcastBody(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-800 focus:border-brand-500 focus:outline-none"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-brand-600 py-2.5 font-bold text-white shadow-sm hover:bg-brand-700 transition disabled:opacity-50"
              >
                <Send size={16} /> Broadcast Now
              </button>
            </form>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100">
            <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Recent Sent Broadcasts</p>
            <div className="space-y-2">
              {campaigns.length === 0 ? (
                <p className="text-xs text-slate-400">No broadcasts sent yet.</p>
              ) : (
                campaigns.slice(0, 3).map((c) => (
                  <div key={c.id} className="text-xs bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                    <p className="font-semibold text-slate-800 line-clamp-1">{c.title}</p>
                    <div className="flex justify-between text-slate-400 mt-1">
                      <span>{c.sentAt}</span>
                      <span className="text-emerald-600 font-medium">{c.deliveredCount} delivered</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {isAddingPromo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Ticket className="text-brand-600" /> Create New Promo Code
            </h3>
            <form onSubmit={handleCreatePromo} className="space-y-3 text-sm">
              <div>
                <label className="block font-semibold text-slate-700">Coupon Code</label>
                <input
                  type="text"
                  placeholder="e.g. MONSOON30"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 uppercase font-mono font-bold"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700">Title / Description</label>
                <input
                  type="text"
                  placeholder="e.g. ₹50 off on fresh veggies"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700">Discount Type</label>
                  <select
                    value={newType}
                    onChange={(e) => setNewType(e.target.value as any)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  >
                    <option value="fixed_amount">Flat ₹ Discount</option>
                    <option value="percentage">Percentage % OFF</option>
                    <option value="free_delivery">Free Delivery Coupon</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700">Value (₹ or %)</label>
                  <input
                    type="number"
                    value={newValue}
                    onChange={(e) => setNewValue(Number(e.target.value))}
                    disabled={newType === "free_delivery"}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 disabled:opacity-50"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700">Min Order (₹)</label>
                  <input
                    type="number"
                    value={newMinOrder}
                    onChange={(e) => setNewMinOrder(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700">Max Usage Cap</label>
                  <input
                    type="number"
                    value={newMaxUses}
                    onChange={(e) => setNewMaxUses(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                    required
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setIsAddingPromo(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-slate-600 hover:bg-slate-100 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-brand-600 px-4 py-2 text-white font-semibold hover:bg-brand-700 disabled:opacity-50"
                >
                  {busy ? "Saving..." : "Publish Promo"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
