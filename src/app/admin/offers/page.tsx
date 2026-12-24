"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  Camera,
  CheckCircle2,
  Copy,
  ExternalLink,
  Gift,
  History,
  Loader2,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Tag,
  Ticket,
  ToggleLeft,
  ToggleRight,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { useApp } from "@/components/providers";
import { formatINR } from "@/lib/utils";

type TabId =
  | "offers"
  | "coupons"
  | "instagram"
  | "whatsapp"
  | "referrals"
  | "history"
  | "reports";

type OfferRow = {
  id: string;
  key: string;
  title: string;
  subtitle: string | null;
  description: string | null;
  couponCode: string | null;
  discountType: "percentage" | "fixed_amount" | "free_delivery";
  discountValue: string;
  minOrderAmount: string;
  maxDiscount: string | null;
  usageLimit: number;
  perUserLimit: number;
  expiryDays: number;
  expiresAt: string | null;
  isActive: boolean;
  isAutoApply: boolean;
  isProductCredit: boolean;
  configJson: Record<string, any>;
};

type SelectableProduct = {
  id: string;
  name: string;
  categorySlug: string;
  variantId: string;
  variantName: string;
  price: string;
};

type CouponRow = {
  id: string;
  couponCode: string;
  title: string;
  discountType: "percentage" | "fixed_amount" | "free_delivery";
  discountValue: string;
  minimumOrderAmount: string;
  maximumDiscount: string | null;
  usageLimit: number;
  usedCount: number;
  perUserLimit: number;
  expiryDate: string;
  status: "active" | "inactive" | "draft" | "deleted";
  campaignKey: string | null;
  assignedName: string | null;
  assignedUserPhone: string | null;
  isProductCredit: boolean;
  sentAt: string | null;
  sentChannel: string | null;
};

type RewardClaimRow = {
  id: string;
  claimType: "instagram" | "whatsapp";
  customerName: string;
  customerPhone: string;
  orderNumber: string;
  orderTotal: string | null;
  orderStatus: string | null;
  orderPaymentStatus: string | null;
  instagramPostUrl: string | null;
  screenshotUrl: string | null;
  status:
    | "pending"
    | "approved"
    | "rejected"
    | "coupon_generated"
    | "coupon_sent"
    | "redeemed"
    | "expired";
  rejectionReason: string | null;
  couponCode: string | null;
  couponDiscountValue: string | null;
  couponExpiry: string | null;
  couponUsedCount: number;
  couponUsageLimit: number;
  whatsappUrl: string | null;
  whatsappMessage: string | null;
  createdAt: string;
};

type ReferralRow = {
  id: string;
  referralCode: string;
  referrerName: string;
  referrerPhone: string;
  referredName: string;
  referredPhone: string;
  rewardAmount: string;
  rewardStatus: string;
  fraudFlag: string | null;
  couponCode: string | null;
  couponUsedCount: number;
  whatsappUrl: string | null;
  createdAt: string;
};

type ReportData = {
  kpis: {
    totalCouponsGenerated: number;
    totalCouponsSent: number;
    totalCouponsRedeemed: number;
    pendingInstagramRequests: number;
    pendingWhatsAppRequests: number;
    totalDiscountAmount: number;
    totalCampaignRevenue: number;
    referralsTotal: number;
    referralsRewarded: number;
    referralsPending: number;
    referralsFlagged: number;
  };
  campaigns: Array<{
    campaignKey: string;
    couponsGenerated: number;
    couponsSent: number;
    redemptions: number;
    discountTotal: number;
    revenueTotal: number;
  }>;
  customerHistory: Array<{
    profileId: string;
    customerName: string;
    customerPhone: string;
    redemptions: number;
    totalDiscount: number;
    totalSpent: number;
    codes: string[];
  }>;
  recentRedemptions: Array<{
    id: string;
    couponCode: string;
    campaignKey: string | null;
    discountAmount: string;
    orderSubtotal: string;
    orderTotal: string;
    redeemedAt: string;
    customerName: string | null;
    customerPhone: string | null;
    orderNumber: string | null;
  }>;
};

const TABS: Array<{ id: TabId; label: string; Icon: any }> = [
  { id: "offers", label: "All Offers", Icon: Tag },
  { id: "coupons", label: "Coupon Management", Icon: Ticket },
  { id: "instagram", label: "Instagram Rewards", Icon: Camera },
  { id: "whatsapp", label: "WhatsApp Rewards", Icon: MessageCircle },
  { id: "referrals", label: "Referral Rewards", Icon: Users },
  { id: "history", label: "Coupon History", Icon: History },
  { id: "reports", label: "Campaign Reports", Icon: BarChart3 },
];

const STATUS_STYLE: Record<string, string> = {
  pending: "bg-amber-50 text-amber-800 border-amber-200",
  approved: "bg-blue-50 text-blue-800 border-blue-200",
  coupon_generated: "bg-indigo-50 text-indigo-800 border-indigo-200",
  coupon_sent: "bg-teal-50 text-teal-800 border-teal-200",
  redeemed: "bg-emerald-50 text-emerald-800 border-emerald-200",
  rejected: "bg-rose-50 text-rose-800 border-rose-200",
  expired: "bg-slate-100 text-slate-600 border-slate-200",
  rewarded: "bg-emerald-50 text-emerald-800 border-emerald-200",
  flagged: "bg-orange-50 text-orange-800 border-orange-200",
};

function statusLabel(s: string) {
  return s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function AdminOffersAndCouponsPage() {
  const { notify } = useApp();
  const [tab, setTab] = useState<TabId>("offers");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [offers, setOffers] = useState<OfferRow[]>([]);
  const [products, setProducts] = useState<SelectableProduct[]>([]);
  const [coupons, setCoupons] = useState<CouponRow[]>([]);
  const [igClaims, setIgClaims] = useState<RewardClaimRow[]>([]);
  const [waClaims, setWaClaims] = useState<RewardClaimRow[]>([]);
  const [referrals, setReferrals] = useState<ReferralRow[]>([]);
  const [report, setReport] = useState<ReportData | null>(null);

  // Filters & Modals
  const [couponSearch, setCouponSearch] = useState("");
  const [couponCampaign, setCouponCampaign] = useState("all");
  const [historySearch, setHistorySearch] = useState("");
  const [editingOffer, setEditingOffer] = useState<OfferRow | null>(null);
  const [showCreateCoupon, setShowCreateCoupon] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [rejectingClaim, setRejectingClaim] = useState<RewardClaimRow | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  // New coupon form state
  const [cForm, setCForm] = useState({
    couponCode: "",
    title: "",
    campaignKey: "general",
    discountType: "fixed_amount" as "fixed_amount" | "percentage" | "free_delivery",
    discountValue: 50,
    minimumOrderAmount: 299,
    maximumDiscount: "",
    usageLimit: 500,
    perUserLimit: 1,
    expiryDays: 30,
    assignedPhone: "",
    firstOrderOnly: false,
    secondOrderOnly: false,
    requiredComboQty: 0,
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [oRes, cRes, igRes, waRes, refRes, repRes] = await Promise.all([
        fetch("/api/v1/admin/offers", { cache: "no-store" }),
        fetch("/api/v1/admin/coupons", { cache: "no-store" }),
        fetch("/api/v1/admin/rewards?type=instagram", { cache: "no-store" }),
        fetch("/api/v1/admin/rewards?type=whatsapp", { cache: "no-store" }),
        fetch("/api/v1/admin/referrals", { cache: "no-store" }),
        fetch("/api/v1/admin/reports/offers", { cache: "no-store" }),
      ]);
      const [oJson, cJson, igJson, waJson, refJson, repJson] = await Promise.all([
        oRes.json(),
        cRes.json(),
        igRes.json(),
        waRes.json(),
        refRes.json(),
        repRes.json(),
      ]);
      if (oJson?.success) {
        setOffers(oJson.data.offers || []);
        setProducts(oJson.data.products || []);
      }
      if (cJson?.success) setCoupons(cJson.data || []);
      if (igJson?.success) setIgClaims(igJson.data || []);
      if (waJson?.success) setWaClaims(waJson.data || []);
      if (refJson?.success) setReferrals(refJson.data || []);
      if (repJson?.success) setReport(repJson.data || null);
    } catch {
      notify("Failed to load Offers & Coupons data", "error");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    const t = setTimeout(() => void loadAll(), 0);
    return () => clearTimeout(t);
  }, [loadAll]);

  const copyCode = (code: string) => {
    void navigator.clipboard.writeText(code);
    notify(`Copied ${code}`);
  };

  const toggleOffer = async (offer: OfferRow) => {
    setBusyId(offer.id);
    try {
      const res = await fetch("/api/v1/admin/offers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: offer.id, isActive: !offer.isActive }),
      });
      const json = await res.json();
      if (json?.success) {
        setOffers((prev) => prev.map((o) => (o.id === offer.id ? json.data : o)));
        notify(`${offer.title} ${!offer.isActive ? "enabled" : "paused"}`);
      } else notify(json?.error?.message || "Update failed", "error");
    } finally {
      setBusyId(null);
    }
  };

  const saveOfferEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOffer) return;
    setBusyId(editingOffer.id);
    try {
      const res = await fetch("/api/v1/admin/offers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingOffer.id,
          title: editingOffer.title,
          subtitle: editingOffer.subtitle,
          description: editingOffer.description,
          couponCode: editingOffer.couponCode || null,
          discountType: editingOffer.discountType,
          discountValue: Number(editingOffer.discountValue),
          minOrderAmount: Number(editingOffer.minOrderAmount),
          maxDiscount: editingOffer.maxDiscount ? Number(editingOffer.maxDiscount) : null,
          usageLimit: Number(editingOffer.usageLimit),
          perUserLimit: Number(editingOffer.perUserLimit),
          expiryDays: Number(editingOffer.expiryDays),
          expiresAt: editingOffer.expiresAt || null,
          isActive: editingOffer.isActive,
          isAutoApply: editingOffer.isAutoApply,
          isProductCredit: editingOffer.isProductCredit,
          configJson: editingOffer.configJson,
        }),
      });
      const json = await res.json();
      if (json?.success) {
        notify("Offer updated successfully!");
        setEditingOffer(null);
        void loadAll();
      } else {
        notify(json?.error?.message || "Failed to save offer", "error");
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleGenerateDaily = async (offer: OfferRow) => {
    setBusyId(offer.id);
    try {
      const res = await fetch("/api/v1/admin/coupons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate_daily", offerId: offer.id }),
      });
      const json = await res.json();
      if (json?.success) {
        notify(`Daily code ${json.data.couponCode} created! Previous customer coupons remain valid.`);
        void loadAll();
      } else {
        notify(json?.error?.message || "Failed to generate daily code", "error");
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId("create-coupon");
    try {
      const res = await fetch("/api/v1/admin/coupons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          couponCode: cForm.couponCode.trim().toUpperCase(),
          title: cForm.title.trim() || `${cForm.couponCode.toUpperCase()} Offer`,
          campaignKey: cForm.campaignKey === "general" ? null : cForm.campaignKey,
          discountType: cForm.discountType,
          discountValue: cForm.discountType === "free_delivery" ? 0 : Number(cForm.discountValue),
          minimumOrderAmount: Number(cForm.minimumOrderAmount),
          maximumDiscount: cForm.maximumDiscount ? Number(cForm.maximumDiscount) : null,
          usageLimit: Number(cForm.usageLimit),
          perUserLimit: Number(cForm.perUserLimit),
          expiryDays: Number(cForm.expiryDays),
          assignedPhone: cForm.assignedPhone.trim() || null,
          rulesJson: {
            firstOrderOnly: cForm.firstOrderOnly,
            secondOrderOnly: cForm.secondOrderOnly,
            requiredComboQty: cForm.requiredComboQty > 0 ? Number(cForm.requiredComboQty) : undefined,
          },
        }),
      });
      const json = await res.json();
      if (json?.success) {
        notify(`Coupon ${json.data.couponCode} created!`);
        setShowCreateCoupon(false);
        setCForm({
          couponCode: "",
          title: "",
          campaignKey: "general",
          discountType: "fixed_amount",
          discountValue: 50,
          minimumOrderAmount: 299,
          maximumDiscount: "",
          usageLimit: 500,
          perUserLimit: 1,
          expiryDays: 30,
          assignedPhone: "",
          firstOrderOnly: false,
          secondOrderOnly: false,
          requiredComboQty: 0,
        });
        void loadAll();
      } else {
        notify(json?.error?.message || "Failed to create coupon", "error");
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleCoupon = async (coupon: CouponRow) => {
    setBusyId(coupon.id);
    try {
      const next = coupon.status === "active" ? "inactive" : "active";
      const res = await fetch("/api/v1/admin/coupons", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: coupon.id, status: next }),
      });
      const json = await res.json();
      if (json?.success) {
        setCoupons((prev) => prev.map((c) => (c.id === coupon.id ? { ...c, status: next } : c)));
        notify(`${coupon.couponCode} marked ${next}`);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleRewardAction = async (
    claim: RewardClaimRow,
    action: "approve" | "reject" | "mark_sent" | "mark_expired" | "send_whatsapp_api",
    rejectionReason?: string,
  ) => {
    setBusyId(claim.id);
    try {
      const res = await fetch("/api/v1/admin/rewards", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: claim.id, action, rejectionReason }),
      });
      const json = await res.json();
      if (json?.success) {
        if (action === "approve") {
          notify(`Approved! Unique code generated: ${json.data?.coupon?.couponCode}`);
        } else if (action === "reject") {
          notify(`Claim rejected`);
          setRejectingClaim(null);
          setRejectReason("");
        } else if (action === "mark_sent") {
          notify("Marked as sent to customer");
        } else if (action === "send_whatsapp_api") {
          notify("Sent via official WhatsApp Business API!");
        } else {
          notify("Claim marked expired");
        }
        void loadAll();
      } else {
        notify(json?.error?.message || "Action failed", "error");
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleReferralAction = async (id: string, action: "issue_reward" | "flag" | "reject") => {
    setBusyId(id);
    try {
      const res = await fetch("/api/v1/admin/referrals", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action }),
      });
      const json = await res.json();
      if (json?.success) {
        notify(
          action === "issue_reward"
            ? `Referral coupon generated: ${json.data?.coupon?.couponCode}`
            : `Referral marked ${action}`,
        );
        void loadAll();
      } else {
        notify(json?.error?.message || "Failed", "error");
      }
    } finally {
      setBusyId(null);
    }
  };

  const filteredCoupons = useMemo(() => {
    const q = couponSearch.trim().toLowerCase();
    return coupons.filter((c) => {
      if (couponCampaign !== "all" && (c.campaignKey || "general") !== couponCampaign) return false;
      if (!q) return true;
      return (
        c.couponCode.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        (c.assignedUserPhone || "").includes(q) ||
        (c.assignedName || "").toLowerCase().includes(q)
      );
    });
  }, [coupons, couponSearch, couponCampaign]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const list = report?.recentRedemptions ?? [];
    if (!q) return list;
    return list.filter(
      (r) =>
        r.couponCode.toLowerCase().includes(q) ||
        (r.customerName || "").toLowerCase().includes(q) ||
        (r.customerPhone || "").includes(q) ||
        (r.orderNumber || "").toLowerCase().includes(q),
    );
  }, [report, historySearch]);

  const pendingIgCount = igClaims.filter((c) => c.status === "pending").length;
  const pendingWaCount = waClaims.filter((c) => c.status === "pending").length;

  const comboProducts = useMemo(
    () => products.filter((p) => p.categorySlug.includes("combo")),
    [products],
  );

  const renderRewardTable = (claims: RewardClaimRow[], type: "instagram" | "whatsapp") => (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
        <h2 className="font-bold text-slate-900 flex items-center gap-2">
          {type === "instagram" ? (
            <Camera className="h-5 w-5 text-pink-600" />
          ) : (
            <MessageCircle className="h-5 w-5 text-emerald-600" />
          )}
          {type === "instagram" ? "Instagram Rewards (₹500 Product Credit)" : "WhatsApp Status Rewards (₹100 OFF)"}
        </h2>
        <span className="text-xs text-slate-500 font-medium">{claims.length} request(s)</span>
      </div>

      {claims.length === 0 ? (
        <div className="p-10 text-center text-sm text-slate-500">
          No {type === "instagram" ? "Instagram" : "WhatsApp Status"} reward claims submitted yet.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
              <tr>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">{type === "instagram" ? "Post URL" : "Screenshot"}</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Coupon</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {claims.map((claim) => (
                <tr key={claim.id} className="hover:bg-slate-50/70 align-top">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">{claim.customerName}</p>
                    <p className="text-xs text-slate-500">{claim.customerPhone}</p>
                    <p className="text-[11px] text-slate-400">
                      {new Date(claim.createdAt).toLocaleDateString("en-IN")}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-mono text-xs font-bold text-slate-800">{claim.orderNumber}</p>
                    <p className="text-xs text-slate-500">{claim.orderTotal ? formatINR(claim.orderTotal) : "-"}</p>
                    <span className="text-[10px] uppercase font-semibold text-emerald-700">
                      {claim.orderStatus || "order"}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {type === "instagram" ? (
                      claim.instagramPostUrl ? (
                        <a
                          href={claim.instagramPostUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-pink-700 hover:underline"
                        >
                          View Post <ExternalLink size={12} />
                        </a>
                      ) : (
                        "-"
                      )
                    ) : claim.screenshotUrl ? (
                      <button
                        type="button"
                        onClick={() => setPreviewImage(claim.screenshotUrl)}
                        className="group relative h-14 w-14 overflow-hidden rounded-lg border border-slate-200 bg-slate-100"
                      >
                        <img
                          src={claim.screenshotUrl}
                          alt="WhatsApp Status screenshot"
                          className="h-full w-full object-cover group-hover:scale-105 transition"
                        />
                      </button>
                    ) : (
                      "-"
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                        STATUS_STYLE[claim.status] || "bg-slate-100 text-slate-700 border-slate-200"
                      }`}
                    >
                      {statusLabel(claim.status)}
                    </span>
                    {claim.rejectionReason && (
                      <p className="mt-1 max-w-[180px] text-[11px] text-rose-600">{claim.rejectionReason}</p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {claim.couponCode ? (
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs font-bold text-brand-700">{claim.couponCode}</span>
                          <button
                            type="button"
                            onClick={() => copyCode(claim.couponCode!)}
                            className="text-slate-400 hover:text-slate-700"
                            title="Copy code"
                          >
                            <Copy size={12} />
                          </button>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {claim.couponUsedCount}/{claim.couponUsageLimit} used
                          {claim.couponExpiry ? ` · exp ${String(claim.couponExpiry).slice(0, 10)}` : ""}
                        </p>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">Not generated</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex flex-wrap justify-end gap-1.5">
                      {claim.status === "pending" && (
                        <>
                          <button
                            type="button"
                            disabled={busyId === claim.id}
                            onClick={() => void handleRewardAction(claim, "approve")}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            <CheckCircle2 size={13} /> Approve & Generate
                          </button>
                          <button
                            type="button"
                            disabled={busyId === claim.id}
                            onClick={() => {
                              setRejectingClaim(claim);
                              setRejectReason("");
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                          >
                            <XCircle size={13} /> Reject
                          </button>
                        </>
                      )}
                      {claim.couponCode && claim.whatsappUrl && (
                        <a
                          href={claim.whatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                        >
                          <MessageCircle size={13} /> Send WA
                        </a>
                      )}
                      {claim.couponCode && claim.status === "coupon_generated" && (
                        <button
                          type="button"
                          disabled={busyId === claim.id}
                          onClick={() => void handleRewardAction(claim, "mark_sent")}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Send size={12} /> Mark Sent
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Offers & Coupons</h1>
          <p className="text-sm text-slate-500">
            Configure all 8 VeggieFlick offers, dynamic customer-locked reward coupons, approvals, and live ROI reports.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("coupons");
              setShowCreateCoupon(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-brand-700"
          >
            <Plus size={15} /> Create Coupon
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {TABS.map(({ id, label, Icon }) => {
          const active = tab === id;
          const badge =
            id === "instagram" ? pendingIgCount : id === "whatsapp" ? pendingWaCount : 0;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                active
                  ? "border-brand-600 bg-brand-600 text-white shadow-sm"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Icon size={14} />
              <span>{label}</span>
              {badge > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-black ${
                    active ? "bg-white text-brand-700" : "bg-amber-500 text-white"
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin" /> Loading Offers & Coupons...
        </div>
      ) : (
        <>
          {/* 1. ALL OFFERS */}
          {tab === "offers" && (
            <div className="grid gap-4 md:grid-cols-2">
              {offers.map((offer) => (
                <div
                  key={offer.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-600 uppercase">
                          {offer.key.replace(/_/g, " ")}
                        </span>
                        <h3 className="mt-1.5 text-base font-bold text-slate-900">{offer.title}</h3>
                        {offer.subtitle && <p className="text-xs text-slate-500">{offer.subtitle}</p>}
                      </div>
                      <button
                        type="button"
                        disabled={busyId === offer.id}
                        onClick={() => void toggleOffer(offer)}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${
                          offer.isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {offer.isActive ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}
                        {offer.isActive ? "Active" : "Paused"}
                      </button>
                    </div>

                    <p className="mt-2 text-xs text-slate-600 leading-relaxed">{offer.description}</p>

                    <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-semibold">
                      {offer.couponCode && (
                        <span className="rounded-lg border border-dashed border-brand-400 bg-brand-50 px-2 py-0.5 font-mono text-brand-700">
                          {offer.couponCode}
                        </span>
                      )}
                      {offer.isAutoApply && (
                        <span className="rounded-lg bg-purple-50 px-2 py-0.5 text-purple-700">Auto-apply</span>
                      )}
                      {offer.isProductCredit && (
                        <span className="rounded-lg bg-pink-50 px-2 py-0.5 text-pink-700">Product Credit</span>
                      )}
                      <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-slate-700">
                        Min {formatINR(offer.minOrderAmount)}
                      </span>
                      <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-slate-700">
                        Limit {offer.perUserLimit}/user
                      </span>
                      <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-slate-700">
                        Expiry {offer.expiryDays}d
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => setEditingOffer({ ...offer, configJson: { ...(offer.configJson || {}) } })}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                    >
                      <Pencil size={13} /> Configure
                    </button>
                    {offer.configJson?.dailyCodeEnabled && (
                      <button
                        type="button"
                        disabled={busyId === offer.id}
                        onClick={() => void handleGenerateDaily(offer)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
                      >
                        <Sparkles size={13} /> Generate Daily Code
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 2. COUPON MANAGEMENT */}
          {tab === "coupons" && (
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                    <input
                      value={couponSearch}
                      onChange={(e) => setCouponSearch(e.target.value)}
                      placeholder="Search code or phone..."
                      className="rounded-xl border border-slate-200 pl-8 pr-3 py-1.5 text-xs"
                    />
                  </div>
                  <select
                    value={couponCampaign}
                    onChange={(e) => setCouponCampaign(e.target.value)}
                    className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium"
                  >
                    <option value="all">All Campaigns</option>
                    <option value="first_order">First Order</option>
                    <option value="instagram_reward">Instagram Rewards</option>
                    <option value="whatsapp_reward">WhatsApp Rewards</option>
                    <option value="second_order">Second Order</option>
                    <option value="combo">Combo Kit</option>
                    <option value="referral">Referral</option>
                    <option value="general">General</option>
                  </select>
                </div>
                <span className="text-xs font-medium text-slate-500">{filteredCoupons.length} code(s)</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="px-4 py-3">Code</th>
                      <th className="px-4 py-3">Campaign</th>
                      <th className="px-4 py-3">Discount</th>
                      <th className="px-4 py-3">Assigned To</th>
                      <th className="px-4 py-3">Usage</th>
                      <th className="px-4 py-3">Expiry</th>
                      <th className="px-4 py-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredCoupons.map((c) => {
                      const expired = new Date(c.expiryDate).getTime() < Date.now();
                      return (
                        <tr key={c.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-bold text-brand-700">{c.couponCode}</span>
                              <button type="button" onClick={() => copyCode(c.couponCode)} className="text-slate-400 hover:text-slate-700">
                                <Copy size={12} />
                              </button>
                            </div>
                            <p className="text-[11px] text-slate-500 line-clamp-1">{c.title}</p>
                          </td>
                          <td className="px-4 py-3 text-xs font-medium text-slate-600">
                            {(c.campaignKey || "general").replace(/_/g, " ")}
                          </td>
                          <td className="px-4 py-3 text-xs font-bold text-slate-900">
                            {c.discountType === "free_delivery"
                              ? "Free Delivery"
                              : c.discountType === "percentage"
                                ? `${Number(c.discountValue)}% OFF`
                                : `${formatINR(c.discountValue)} OFF`}
                            <p className="font-normal text-slate-500">Min {formatINR(c.minimumOrderAmount)}</p>
                          </td>
                          <td className="px-4 py-3 text-xs">
                            {c.assignedName || c.assignedUserPhone ? (
                              <div>
                                <p className="font-semibold text-slate-800">{c.assignedName || "Customer"}</p>
                                <p className="text-slate-500">{c.assignedUserPhone}</p>
                              </div>
                            ) : (
                              <span className="text-slate-400">Public</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs font-medium">
                            {c.usedCount}/{c.usageLimit}
                            <p className="text-[11px] text-slate-400">{c.perUserLimit}/user</p>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">
                            {String(c.expiryDate).slice(0, 10)}
                            {expired && <p className="text-[10px] font-bold text-rose-600">Expired</p>}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              disabled={busyId === c.id}
                              onClick={() => void handleToggleCoupon(c)}
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${
                                c.status === "active"
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-slate-100 text-slate-500"
                              }`}
                            >
                              {c.status === "active" ? <ToggleRight size={15} /> : <ToggleLeft size={15} />}
                              {c.status === "active" ? "Active" : "Disabled"}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 3. INSTAGRAM REWARDS */}
          {tab === "instagram" && renderRewardTable(igClaims, "instagram")}

          {/* 4. WHATSAPP REWARDS */}
          {tab === "whatsapp" && renderRewardTable(waClaims, "whatsapp")}

          {/* 5. REFERRAL REWARDS */}
          {tab === "referrals" && (
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                <h2 className="font-bold text-slate-900 flex items-center gap-2">
                  <Gift className="h-5 w-5 text-purple-600" /> Referral Rewards & Fraud Review
                </h2>
                <span className="text-xs text-slate-500">{referrals.length} referral(s)</span>
              </div>
              {referrals.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  No referrals recorded yet. Customers can share their unique referral code from `/account`.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                      <tr>
                        <th className="px-4 py-3">Referrer</th>
                        <th className="px-4 py-3">Referred Customer</th>
                        <th className="px-4 py-3">Code</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Reward Coupon</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {referrals.map((r) => (
                        <tr key={r.id}>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900">{r.referrerName}</p>
                            <p className="text-xs text-slate-500">{r.referrerPhone}</p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-800">{r.referredName}</p>
                            <p className="text-xs text-slate-500">{r.referredPhone}</p>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs font-bold">{r.referralCode}</td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                                STATUS_STYLE[r.rewardStatus] || "bg-slate-100 text-slate-700 border-slate-200"
                              }`}
                            >
                              {statusLabel(r.rewardStatus)}
                            </span>
                            {r.fraudFlag && (
                              <p className="mt-1 flex items-center gap-1 text-[11px] text-orange-700">
                                <ShieldAlert size={11} /> {r.fraudFlag}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            {r.couponCode ? (
                              <span className="font-mono font-bold text-brand-700">{r.couponCode}</span>
                            ) : (
                              formatINR(r.rewardAmount)
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex justify-end gap-1.5">
                              {!r.couponCode && r.rewardStatus !== "rejected" && (
                                <button
                                  type="button"
                                  disabled={busyId === r.id}
                                  onClick={() => void handleReferralAction(r.id, "issue_reward")}
                                  className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-700"
                                >
                                  Issue ₹{Number(r.rewardAmount)}
                                </button>
                              )}
                              {r.rewardStatus === "pending" && (
                                <button
                                  type="button"
                                  onClick={() => void handleReferralAction(r.id, "flag")}
                                  className="rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1 text-xs font-bold text-orange-700"
                                >
                                  Flag
                                </button>
                              )}
                              {r.whatsappUrl && (
                                <a
                                  href={r.whatsappUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800"
                                >
                                  Send WA
                                </a>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 6. COUPON HISTORY */}
          {tab === "history" && (
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
                <h2 className="font-bold text-slate-900">Coupon Redemption History</h2>
                <input
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Search code, customer, order #..."
                  className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
                />
              </div>
              {filteredHistory.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">No coupon redemptions recorded yet.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                      <tr>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Coupon</th>
                        <th className="px-4 py-3">Customer</th>
                        <th className="px-4 py-3">Order #</th>
                        <th className="px-4 py-3">Discount</th>
                        <th className="px-4 py-3 text-right">Order Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredHistory.map((h) => (
                        <tr key={h.id}>
                          <td className="px-4 py-3 text-xs text-slate-500">
                            {new Date(h.redeemedAt).toLocaleString("en-IN")}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs font-bold text-brand-700">{h.couponCode}</td>
                          <td className="px-4 py-3 text-xs">
                            <p className="font-semibold text-slate-800">{h.customerName || "Customer"}</p>
                            <p className="text-slate-500">{h.customerPhone || "-"}</p>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs">{h.orderNumber || "-"}</td>
                          <td className="px-4 py-3 text-xs font-bold text-emerald-700">−{formatINR(h.discountAmount)}</td>
                          <td className="px-4 py-3 text-right text-xs font-bold text-slate-900">
                            {formatINR(h.orderTotal)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 7. CAMPAIGN REPORTS */}
          {tab === "reports" && report && (
            <div className="space-y-6">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: "Coupons Generated", value: report.kpis.totalCouponsGenerated },
                  { label: "Coupons Sent", value: report.kpis.totalCouponsSent },
                  { label: "Coupons Redeemed", value: report.kpis.totalCouponsRedeemed },
                  { label: "Pending Instagram", value: report.kpis.pendingInstagramRequests },
                  { label: "Pending WhatsApp", value: report.kpis.pendingWhatsAppRequests },
                  { label: "Total Discounts", value: formatINR(report.kpis.totalDiscountAmount) },
                  { label: "Campaign Revenue", value: formatINR(report.kpis.totalCampaignRevenue) },
                  { label: "Referrals Rewarded", value: `${report.kpis.referralsRewarded}/${report.kpis.referralsTotal}` },
                ].map((kpi) => (
                  <div key={kpi.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{kpi.label}</p>
                    <p className="mt-1.5 text-2xl font-black text-slate-900">{kpi.value}</p>
                  </div>
                ))}
              </div>

              <div className="grid gap-5 lg:grid-cols-2">
                <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
                  <div className="border-b border-slate-100 px-5 py-3.5 font-bold text-slate-900 text-sm">
                    Campaign-wise Performance
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 uppercase text-slate-500">
                        <tr>
                          <th className="px-4 py-2.5">Campaign</th>
                          <th className="px-4 py-2.5">Gen / Sent</th>
                          <th className="px-4 py-2.5">Used</th>
                          <th className="px-4 py-2.5">Discount</th>
                          <th className="px-4 py-2.5 text-right">Revenue</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {report.campaigns.map((c) => (
                          <tr key={c.campaignKey}>
                            <td className="px-4 py-2.5 font-semibold text-slate-800 capitalize">
                              {c.campaignKey.replace(/_/g, " ")}
                            </td>
                            <td className="px-4 py-2.5">
                              {c.couponsGenerated} / {c.couponsSent}
                            </td>
                            <td className="px-4 py-2.5">{c.redemptions}</td>
                            <td className="px-4 py-2.5 text-rose-700 font-semibold">{formatINR(c.discountTotal)}</td>
                            <td className="px-4 py-2.5 text-right font-bold text-emerald-700">
                              {formatINR(c.revenueTotal)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
                  <div className="border-b border-slate-100 px-5 py-3.5 font-bold text-slate-900 text-sm">
                    Customer-wise Coupon History
                  </div>
                  {report.customerHistory.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">No customer redemptions yet.</div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 uppercase text-slate-500">
                          <tr>
                            <th className="px-4 py-2.5">Customer</th>
                            <th className="px-4 py-2.5">Codes</th>
                            <th className="px-4 py-2.5">Saved</th>
                            <th className="px-4 py-2.5 text-right">Spent</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {report.customerHistory.map((ch) => (
                            <tr key={ch.profileId || ch.customerPhone}>
                              <td className="px-4 py-2.5">
                                <p className="font-semibold text-slate-800">{ch.customerName}</p>
                                <p className="text-slate-400">{ch.customerPhone}</p>
                              </td>
                              <td className="px-4 py-2.5 font-mono text-[11px]">{ch.codes.join(", ")}</td>
                              <td className="px-4 py-2.5 font-semibold text-emerald-700">
                                {formatINR(ch.totalDiscount)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-bold">{formatINR(ch.totalSpent)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* EDIT OFFER MODAL */}
      {editingOffer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900">Configure Offer: {editingOffer.key}</h3>
              <button type="button" onClick={() => setEditingOffer(null)} className="text-slate-400 hover:text-slate-700">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={saveOfferEdit} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Offer Title</label>
                <input
                  value={editingOffer.title}
                  onChange={(e) => setEditingOffer({ ...editingOffer, title: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Coupon Code (optional)</label>
                  <input
                    value={editingOffer.couponCode || ""}
                    onChange={(e) => setEditingOffer({ ...editingOffer, couponCode: e.target.value.toUpperCase() })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Discount Type</label>
                  <select
                    value={editingOffer.discountType}
                    onChange={(e) => setEditingOffer({ ...editingOffer, discountType: e.target.value as any })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  >
                    <option value="fixed_amount">Fixed ₹ OFF</option>
                    <option value="percentage">Percentage % OFF</option>
                    <option value="free_delivery">Free Delivery</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Discount Value</label>
                  <input
                    type="number"
                    value={editingOffer.discountValue}
                    onChange={(e) => setEditingOffer({ ...editingOffer, discountValue: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Min Order (₹)</label>
                  <input
                    type="number"
                    value={editingOffer.minOrderAmount}
                    onChange={(e) => setEditingOffer({ ...editingOffer, minOrderAmount: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Expiry (days)</label>
                  <input
                    type="number"
                    value={editingOffer.expiryDays}
                    onChange={(e) => setEditingOffer({ ...editingOffer, expiryDays: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Global Usage Limit</label>
                  <input
                    type="number"
                    value={editingOffer.usageLimit}
                    onChange={(e) => setEditingOffer({ ...editingOffer, usageLimit: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Per-Customer Limit</label>
                  <input
                    type="number"
                    value={editingOffer.perUserLimit}
                    onChange={(e) => setEditingOffer({ ...editingOffer, perUserLimit: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  />
                </div>
              </div>

              {editingOffer.key === "free_delivery" && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Free Delivery Threshold (₹)</label>
                  <input
                    type="number"
                    value={editingOffer.configJson?.freeDeliveryThreshold ?? editingOffer.minOrderAmount}
                    onChange={(e) =>
                      setEditingOffer({
                        ...editingOffer,
                        minOrderAmount: e.target.value,
                        configJson: { ...editingOffer.configJson, freeDeliveryThreshold: Number(e.target.value) },
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  />
                </div>
              )}

              {editingOffer.key === "combo" && (
                <div className="space-y-2 rounded-xl border border-slate-200 p-3">
                  <label className="block text-xs font-bold text-slate-700">Selected Combo Kits (min 2 required)</label>
                  <div className="max-h-36 overflow-y-auto space-y-1">
                    {comboProducts.map((cp) => {
                      const selectedIds: string[] = Array.isArray(editingOffer.configJson?.eligibleComboIds)
                        ? editingOffer.configJson.eligibleComboIds
                        : [];
                      const checked = selectedIds.includes(cp.id);
                      return (
                        <label key={cp.id} className="flex items-center gap-2 text-xs">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              const next = checked
                                ? selectedIds.filter((id) => id !== cp.id)
                                : [...selectedIds, cp.id];
                              setEditingOffer({
                                ...editingOffer,
                                configJson: { ...editingOffer.configJson, eligibleComboIds: next },
                              });
                            }}
                          />
                          <span>{cp.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {editingOffer.key === "free_mini_product" && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Complimentary Free Mini Product</label>
                  <select
                    value={editingOffer.configJson?.freeProductId || ""}
                    onChange={(e) => {
                      const picked = products.find((p) => p.id === e.target.value);
                      setEditingOffer({
                        ...editingOffer,
                        configJson: {
                          ...editingOffer.configJson,
                          freeProductId: picked?.id ?? null,
                          freeVariantId: picked?.variantId ?? null,
                          freeProductName: picked?.name ?? null,
                        },
                      });
                    }}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  >
                    <option value="">Select a complimentary product...</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.variantName}) — ₹{p.price}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex flex-wrap gap-4 pt-1 text-xs font-semibold text-slate-700">
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={editingOffer.isActive}
                    onChange={(e) => setEditingOffer({ ...editingOffer, isActive: e.target.checked })}
                  />
                  Active
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={editingOffer.isAutoApply}
                    onChange={(e) => setEditingOffer({ ...editingOffer, isAutoApply: e.target.checked })}
                  />
                  Auto-Apply at Checkout
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingOffer(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId === editingOffer.id}
                  className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-bold text-white hover:bg-brand-700"
                >
                  Save Offer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CREATE COUPON MODAL */}
      {showCreateCoupon && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900">Create New Coupon</h3>
              <button type="button" onClick={() => setShowCreateCoupon(false)} className="text-slate-400">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateCoupon} className="space-y-3 text-sm">
              <input
                placeholder="Coupon Code (e.g. PONGAL50)"
                value={cForm.couponCode}
                onChange={(e) => setCForm({ ...cForm, couponCode: e.target.value.toUpperCase() })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono uppercase font-bold"
                required
              />
              <input
                placeholder="Title"
                value={cForm.title}
                onChange={(e) => setCForm({ ...cForm, title: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
                required
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={cForm.campaignKey}
                  onChange={(e) => setCForm({ ...cForm, campaignKey: e.target.value })}
                  className="rounded-xl border border-slate-200 px-3 py-2"
                >
                  <option value="general">General</option>
                  <option value="first_order">First Order</option>
                  <option value="second_order">Second Order</option>
                  <option value="combo">Combo Kit</option>
                  <option value="instagram_reward">Instagram</option>
                  <option value="whatsapp_reward">WhatsApp</option>
                  <option value="referral">Referral</option>
                </select>
                <select
                  value={cForm.discountType}
                  onChange={(e) => setCForm({ ...cForm, discountType: e.target.value as any })}
                  className="rounded-xl border border-slate-200 px-3 py-2"
                >
                  <option value="fixed_amount">Fixed ₹</option>
                  <option value="percentage">Percent %</option>
                  <option value="free_delivery">Free Delivery</option>
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="number"
                  placeholder="Value"
                  value={cForm.discountValue}
                  onChange={(e) => setCForm({ ...cForm, discountValue: Number(e.target.value) })}
                  className="rounded-xl border border-slate-200 px-3 py-2"
                />
                <input
                  type="number"
                  placeholder="Min ₹"
                  value={cForm.minimumOrderAmount}
                  onChange={(e) => setCForm({ ...cForm, minimumOrderAmount: Number(e.target.value) })}
                  className="rounded-xl border border-slate-200 px-3 py-2"
                />
                <input
                  type="number"
                  placeholder="Expiry d"
                  value={cForm.expiryDays}
                  onChange={(e) => setCForm({ ...cForm, expiryDays: Number(e.target.value) })}
                  className="rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  placeholder="Total Limit"
                  value={cForm.usageLimit}
                  onChange={(e) => setCForm({ ...cForm, usageLimit: Number(e.target.value) })}
                  className="rounded-xl border border-slate-200 px-3 py-2"
                />
                <input
                  type="number"
                  placeholder="Per User"
                  value={cForm.perUserLimit}
                  onChange={(e) => setCForm({ ...cForm, perUserLimit: Number(e.target.value) })}
                  className="rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
              <input
                placeholder="Lock to customer phone (optional, 10 digits)"
                value={cForm.assignedPhone}
                onChange={(e) => setCForm({ ...cForm, assignedPhone: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
              <div className="flex flex-wrap gap-3 text-xs font-semibold">
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={cForm.firstOrderOnly}
                    onChange={(e) => setCForm({ ...cForm, firstOrderOnly: e.target.checked })}
                  />
                  1st Order Only
                </label>
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={cForm.secondOrderOnly}
                    onChange={(e) => setCForm({ ...cForm, secondOrderOnly: e.target.checked })}
                  />
                  2nd Order Only
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCreateCoupon(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId === "create-coupon"}
                  className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-bold text-white"
                >
                  Create Coupon
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REJECT REASON MODAL */}
      {rejectingClaim && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl space-y-3">
            <h3 className="font-bold text-slate-900">Reject Claim ({rejectingClaim.orderNumber})</h3>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Enter reason (e.g., Post missing @veggieflick tag / screenshot unclear)..."
              className="w-full rounded-xl border border-slate-200 p-3 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectingClaim(null)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!rejectReason.trim() || busyId === rejectingClaim.id}
                onClick={() => void handleRewardAction(rejectingClaim, "reject", rejectReason)}
                className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
              >
                Confirm Reject
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SCREENSHOT LIGHTBOX */}
      {previewImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          onClick={() => setPreviewImage(null)}
        >
          <div className="relative max-h-[90vh] max-w-lg overflow-hidden rounded-2xl bg-white p-2 shadow-2xl">
            <button
              type="button"
              onClick={() => setPreviewImage(null)}
              className="absolute right-3 top-3 rounded-full bg-slate-900/70 p-1.5 text-white"
            >
              <X size={16} />
            </button>
            <img src={previewImage} alt="WhatsApp Status preview" className="max-h-[82vh] w-auto rounded-xl" />
          </div>
        </div>
      )}
    </div>
  );
}
