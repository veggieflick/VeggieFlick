"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Camera, CheckCircle2, Copy, Loader2, MessageCircle, Upload } from "lucide-react";
import { useApp } from "@/components/providers";
import { formatINR } from "@/lib/utils";

type CustomerOrder = {
  id: string;
  orderNumber: string;
  grandTotal: string;
  orderStatus: string;
  createdAt: string;
};

type ClaimItem = {
  id: string;
  claimType: "instagram" | "whatsapp";
  orderNumber: string;
  status: string;
  rejectionReason: string | null;
  couponCode: string | null;
  discountValue: string | null;
  couponExpiry: string | null;
  createdAt: string;
};

type UserCoupon = {
  id: string;
  couponCode: string;
  title: string;
  discountValue: string;
  minimumOrderAmount: string;
  expiryDate: string;
  usedCount: number;
  usageLimit: number;
  status: string;
};

export function RewardSubmissionSection() {
  const { user, userLoading, notify } = useApp();
  const [activeType, setActiveType] = useState<"instagram" | "whatsapp">("instagram");
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [claims, setClaims] = useState<ClaimItem[]>([]);
  const [userCoupons, setUserCoupons] = useState<UserCoupon[]>([]);
  const [loading, setLoading] = useState(false);

  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [orderIdentifier, setOrderIdentifier] = useState("");
  const [instagramPostUrl, setInstagramPostUrl] = useState("");
  const [screenshotUrl, setScreenshotUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await fetch("/api/v1/rewards", { cache: "no-store" });
      const json = await res.json();
      if (json?.success) {
        setOrders(json.data.orders || []);
        setClaims(json.data.claims || []);
        setUserCoupons(json.data.coupons || []);
        setCustomerName((prev) => prev || user.fullName || "");
        setCustomerPhone((prev) => prev || user.phone || "");
        if (json.data.orders?.length > 0) {
          setOrderIdentifier((prev) => prev || json.data.orders[0].orderNumber);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) void loadData();
  }, [user, loadData]);

  async function handleFileUpload(file: File | null) {
    if (!file) return;
    setUploading(true);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/v1/rewards/upload", { method: "POST", body: fd });
      const json = await res.json();
      if (!json.success) {
        setFeedback({ type: "err", text: json.error?.message || "Upload failed" });
        return;
      }
      setScreenshotUrl(json.data.url);
      notify("Screenshot uploaded!");
    } catch {
      setFeedback({ type: "err", text: "Network error uploading screenshot" });
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/v1/rewards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          claimType: activeType,
          customerName,
          customerPhone,
          orderIdentifier,
          instagramPostUrl: activeType === "instagram" ? instagramPostUrl : undefined,
          screenshotUrl: activeType === "whatsapp" ? screenshotUrl : undefined,
        }),
      });
      const json = await res.json();
      if (!json.success) {
        setFeedback({ type: "err", text: json.error?.message || "Could not submit reward claim" });
        return;
      }
      setInstagramPostUrl("");
      setScreenshotUrl("");
      setFeedback({
        type: "ok",
        text: "Claim submitted! Our team will verify and send your unique coupon code after approval.",
      });
      notify("Reward claim submitted!");
      void loadData();
    } catch {
      setFeedback({ type: "err", text: "Network error submitting claim" });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      id="claim-rewards"
      className="mt-12 rounded-3xl border border-emerald-200/80 bg-white p-6 md:p-8 shadow-sm scroll-mt-24"
    >
      <div className="mb-6">
        <span className="chip bg-pink-50 text-pink-800 border border-pink-200 font-extrabold text-[10px] uppercase tracking-wider">
          Claim Social Rewards
        </span>
        <h2 className="mt-2 text-2xl font-extrabold text-ink tracking-tight">
          Submit Instagram or WhatsApp Status Reward
        </h2>
        <p className="mt-1 text-xs md:text-sm text-slate-600 max-w-2xl">
          Share your VeggieFlick order on Instagram tagging <strong>@veggieflick</strong> (₹500 product credit) or post our official poster on WhatsApp Status (₹100 OFF coupon). All claims are verified by our team before issuing a unique single-use code.
        </p>
      </div>

      {userLoading ? (
        <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Checking account...
        </div>
      ) : !user ? (
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="font-bold text-slate-900">Sign in to claim your reward</p>
            <p className="text-xs text-slate-600 mt-0.5">
              Use your existing VeggieFlick customer login so we can verify your order ID and assign your personal coupon securely.
            </p>
          </div>
          <Link
            href="/login?redirect=/offers%23claim-rewards"
            className="btn btn-primary bg-emerald-800 hover:bg-emerald-900 text-white font-bold text-xs px-5 py-2.5 rounded-xl shrink-0"
          >
            Sign In to Submit
          </Link>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <div>
            <div className="flex gap-2 mb-4">
              <button
                type="button"
                onClick={() => {
                  setActiveType("instagram");
                  setFeedback(null);
                }}
                className={`flex-1 inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-extrabold transition ${
                  activeType === "instagram"
                    ? "border-pink-600 bg-pink-600 text-white"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                <Camera size={15} /> Instagram (₹500 Credit)
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveType("whatsapp");
                  setFeedback(null);
                }}
                className={`flex-1 inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-extrabold transition ${
                  activeType === "whatsapp"
                    ? "border-emerald-700 bg-emerald-700 text-white"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                <MessageCircle size={15} /> WhatsApp Status (₹100 OFF)
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3 text-sm">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Customer Name</label>
                  <input
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Registered Mobile</label>
                  <input
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="10-digit mobile number"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Eligible Order ID</label>
                {orders.length > 0 ? (
                  <select
                    value={orderIdentifier}
                    onChange={(e) => setOrderIdentifier(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                    required
                  >
                    {orders.map((o) => (
                      <option key={o.id} value={o.orderNumber}>
                        {o.orderNumber} — {formatINR(o.grandTotal)} ({o.orderStatus})
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={orderIdentifier}
                    onChange={(e) => setOrderIdentifier(e.target.value)}
                    placeholder="e.g. VF261224123456"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                    required
                  />
                )}
              </div>

              {activeType === "instagram" ? (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Instagram Post / Reel URL (must tag @veggieflick)
                  </label>
                  <input
                    type="url"
                    value={instagramPostUrl}
                    onChange={(e) => setInstagramPostUrl(e.target.value)}
                    placeholder="https://www.instagram.com/p/..."
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                    required
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    WhatsApp Status Screenshot (JPG/PNG/WebP, max 4 MB)
                  </label>
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-emerald-300 bg-emerald-50/50 px-4 py-4 text-xs font-bold text-emerald-900 hover:bg-emerald-50">
                    {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload size={16} />}
                    <span>{screenshotUrl ? "Screenshot uploaded — click to replace" : "Click to upload screenshot"}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => void handleFileUpload(e.target.files?.[0] ?? null)}
                    />
                  </label>
                  {screenshotUrl && (
                    <img
                      src={screenshotUrl}
                      alt="Uploaded WhatsApp Status preview"
                      className="mt-2 h-28 w-auto rounded-xl border border-slate-200 object-cover"
                    />
                  )}
                </div>
              )}

              {feedback && (
                <div
                  className={`rounded-xl border p-3 text-xs font-semibold ${
                    feedback.type === "ok"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-rose-200 bg-rose-50 text-rose-800"
                  }`}
                >
                  {feedback.text}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || uploading || (activeType === "whatsapp" && !screenshotUrl)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-800 px-5 py-3 text-xs font-extrabold text-white hover:bg-emerald-900 disabled:opacity-50"
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 size={15} />}
                <span>Submit Reward Claim for Verification</span>
              </button>
            </form>
          </div>

          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <h3 className="text-sm font-extrabold text-slate-900 mb-3">Your Submitted Claims</h3>
              {loading ? (
                <p className="text-xs text-slate-500">Loading...</p>
              ) : claims.length === 0 ? (
                <p className="text-xs text-slate-500">No reward claims submitted yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {claims.map((c) => (
                    <div key={c.id} className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold capitalize text-slate-900">
                          {c.claimType} · {c.orderNumber}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                          {c.status.replace(/_/g, " ")}
                        </span>
                      </div>
                      {c.couponCode && (
                        <div className="mt-2 flex items-center justify-between rounded-lg bg-emerald-50 px-2.5 py-1.5 border border-emerald-200">
                          <span className="font-mono font-black text-emerald-900">{c.couponCode}</span>
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard.writeText(c.couponCode!);
                              notify(`Copied ${c.couponCode}`);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800"
                          >
                            <Copy size={12} /> Copy
                          </button>
                        </div>
                      )}
                      {c.rejectionReason && <p className="mt-1 text-rose-600">{c.rejectionReason}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {userCoupons.length > 0 && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
                <h3 className="text-sm font-extrabold text-emerald-950 mb-2">Your Personal Reward Coupons</h3>
                <div className="space-y-2">
                  {userCoupons.map((uc) => (
                    <div key={uc.id} className="flex items-center justify-between rounded-xl bg-white p-2.5 border border-emerald-200 text-xs">
                      <div>
                        <p className="font-mono font-black text-emerald-900">{uc.couponCode}</p>
                        <p className="text-[11px] text-slate-500">
                          ₹{Number(uc.discountValue)} OFF · {uc.usedCount >= uc.usageLimit ? "Used" : `Exp ${String(uc.expiryDate).slice(0, 10)}`}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(uc.couponCode);
                          notify(`Copied ${uc.couponCode}`);
                        }}
                        className="rounded-lg bg-emerald-800 px-2.5 py-1 text-[11px] font-bold text-white"
                      >
                        Copy
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
