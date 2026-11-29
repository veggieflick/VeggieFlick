"use client";

import { useCallback, useEffect, useState } from "react";
import { Wallet, Search, ArrowUpRight, ArrowDownRight, Award, Loader2, RefreshCw } from "lucide-react";
import { formatINR } from "@/lib/utils";
import { useApp } from "@/components/providers";

type CustomerRow = {
  id: string;
  name: string;
  phone: string;
  email: string;
  area: string;
  ordersCount: number;
  totalSpent: number;
  walletBalance: number;
  loyaltyTier: string;
  joinedDate: string;
};

type Summary = {
  totalCustomers: number;
  totalWalletBalance: number;
  vipCount: number;
  avgLtv: number;
};

export default function AdminCustomersPage() {
  const { notify } = useApp();
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [summary, setSummary] = useState<Summary>({
    totalCustomers: 0,
    totalWalletBalance: 0,
    vipCount: 0,
    avgLtv: 0,
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerRow | null>(null);
  const [walletAmount, setWalletAmount] = useState(100);
  const [walletNote, setWalletNote] = useState("Goodwill adjustment from admin");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/admin/customers", { cache: "no-store" });
      const json = await res.json();
      if (json?.success && json.data) {
        setCustomers(json.data.customers || []);
        setSummary(json.data.summary || { totalCustomers: 0, totalWalletBalance: 0, vipCount: 0, avgLtv: 0 });
      }
    } catch {
      notify("Failed to load customers from database", "error");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  const filtered = customers.filter(
    (c) =>
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.phone.includes(search) ||
      c.area.toLowerCase().includes(search.toLowerCase()),
  );

  const handleWalletAdjust = async (type: "credit" | "debit") => {
    if (!selectedCustomer) return;
    setBusy(true);
    try {
      const res = await fetch("/api/v1/admin/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId: selectedCustomer.id,
          type,
          amount: walletAmount,
          note: walletNote || "Admin wallet adjustment",
        }),
      });
      const json = await res.json();
      setBusy(false);
      if (!json?.success) {
        notify(json?.error?.message || "Wallet adjustment failed", "error");
        return;
      }
      notify(
        `Successfully ${type === "credit" ? "credited" : "debited"} ${formatINR(walletAmount)} to ${selectedCustomer.name}'s wallet`,
      );
      setSelectedCustomer(null);
      void load();
    } catch {
      setBusy(false);
      notify("Network error adjusting wallet", "error");
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Customer Relationship Management (CRM)</h1>
          <p className="text-sm text-muted">
            Live registered customers from PostgreSQL, wallet refunds, cashback credits, and loyalty tiers.
          </p>
        </div>
        <button type="button" onClick={() => void load()} className="btn btn-outline px-4 py-2 text-xs font-bold">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card p-4">
          <p className="text-xs font-bold text-muted uppercase">Registered Customers</p>
          <p className="text-2xl font-extrabold text-ink mt-1">{summary.totalCustomers}</p>
          <p className="text-xs text-emerald-700 font-semibold mt-0.5">Live database count</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-bold text-muted uppercase">Outstanding Wallet Balance</p>
          <p className="text-2xl font-extrabold text-emerald-700 mt-1">{formatINR(summary.totalWalletBalance)}</p>
          <p className="text-xs text-muted mt-0.5">Available for checkout</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-bold text-muted uppercase">Gold & Platinum VIPs</p>
          <p className="text-2xl font-extrabold text-purple-700 mt-1">{summary.vipCount}</p>
          <p className="text-xs text-purple-800 font-semibold mt-0.5">High-retention members</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-bold text-muted uppercase">Average Customer LTV</p>
          <p className="text-2xl font-extrabold text-sky-900 mt-1">{formatINR(summary.avgLtv)}</p>
          <p className="text-xs text-sky-800 font-semibold mt-0.5">Lifetime order value</p>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="p-4 border-b border-line flex flex-wrap items-center justify-between gap-3 bg-slate-50">
          <div className="relative flex-1 max-w-sm">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, phone or area..."
              className="input pl-9 w-full text-xs"
            />
          </div>
          <span className="text-xs font-bold text-slate-500">Showing {filtered.length} customers</span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-xs text-muted">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading customers from database...
          </div>
        ) : filtered.length === 0 ? (
          <p className="py-14 text-center text-xs text-muted">No matching customers found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface text-muted uppercase tracking-wider font-semibold border-b border-line">
                <tr>
                  <th className="px-4 py-3">Customer Name</th>
                  <th className="px-4 py-3">Phone & Area</th>
                  <th className="px-4 py-3">Total Orders</th>
                  <th className="px-4 py-3">Lifetime Spend</th>
                  <th className="px-4 py-3">Wallet Balance</th>
                  <th className="px-4 py-3">Loyalty Tier</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((c) => (
                  <tr key={c.id} className="border-t border-line hover:bg-surface/50">
                    <td className="px-4 py-3 font-bold text-ink">
                      <p>{c.name}</p>
                      <p className="text-[10px] text-muted font-normal">{c.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-mono">+91 {c.phone}</p>
                      <p className="text-[11px] text-muted">{c.area}</p>
                    </td>
                    <td className="px-4 py-3 font-bold">{c.ordersCount} orders</td>
                    <td className="px-4 py-3 font-extrabold text-ink">{formatINR(c.totalSpent)}</td>
                    <td className="px-4 py-3">
                      <span className="font-extrabold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                        {formatINR(c.walletBalance)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`chip font-bold text-[10px] ${
                          c.loyaltyTier === "Platinum"
                            ? "bg-purple-100 text-purple-900 border-purple-200"
                            : c.loyaltyTier === "Gold"
                              ? "bg-amber-100 text-amber-900 border-amber-200"
                              : "bg-slate-100 text-slate-800"
                        }`}
                      >
                        <Award size={10} className="inline mr-1" /> {c.loyaltyTier}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedCustomer(c)}
                        className="btn btn-outline btn-sm text-xs font-bold bg-white text-emerald-800 border-emerald-300 hover:bg-emerald-50"
                      >
                        <Wallet size={13} /> Adjust Wallet
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedCustomer && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="card w-full max-w-md bg-white p-5 shadow-2xl rounded-2xl">
            <h3 className="text-base font-bold text-ink flex items-center gap-2 border-b border-line pb-3">
              <Wallet className="text-emerald-600" size={18} /> Manage Customer Wallet Balance
            </h3>

            <div className="mt-4 space-y-3 text-xs">
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                <p className="font-bold text-ink">{selectedCustomer.name}</p>
                <p className="text-muted">+91 {selectedCustomer.phone} · {selectedCustomer.area}</p>
                <p className="mt-1 text-xs">
                  Current Balance: <strong className="text-emerald-700">{formatINR(selectedCustomer.walletBalance)}</strong>
                </p>
              </div>

              <div>
                <label className="block font-bold text-slate-700">Amount (₹)</label>
                <input
                  type="number"
                  min={1}
                  value={walletAmount}
                  onChange={(e) => setWalletAmount(Number(e.target.value))}
                  className="input mt-1 w-full text-xs font-bold"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700">Audit Note / Reason</label>
                <input
                  type="text"
                  value={walletNote}
                  onChange={(e) => setWalletNote(e.target.value)}
                  placeholder="e.g. Goodwill refund"
                  className="input mt-1 w-full text-xs"
                />
              </div>

              <div className="mt-5 flex gap-2 pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setSelectedCustomer(null)}
                  className="btn btn-outline flex-1 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleWalletAdjust("debit")}
                  className="btn btn-outline flex-1 text-xs font-bold text-red-600 border-red-200 hover:bg-red-50 disabled:opacity-50"
                >
                  <ArrowDownRight size={14} /> Debit ₹{walletAmount}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleWalletAdjust("credit")}
                  className="btn btn-primary flex-1 text-xs font-bold bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  <ArrowUpRight size={14} /> Credit ₹{walletAmount}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
