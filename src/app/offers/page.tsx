import type { Metadata } from "next";
import Link from "next/link";
import { Tag, Sparkles, Gift, ArrowRight, Clock, Bike, Leaf } from "lucide-react";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { promotionalOffers } from "@/db/schema";
import { Breadcrumb } from "@/components/ui/primitives";
import { RewardSubmissionSection } from "@/components/reward-submission-section";
import { formatINR } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Special Offers & Coupons — VeggieFlick Chennai",
  description:
    "Save on freshly cut vegetables, recipe meal kits, pre-cut fruit bowls and healthy sprouts across K.K. Nagar and Chennai.",
  alternates: { canonical: "/offers" },
};

const PERKS = [
  {
    icon: Leaf,
    title: "Zero Waste Cooking",
    desc: "Save 20–30 minutes of prep every morning with 100% usable washed and cut produce.",
  },
  {
    icon: Bike,
    title: "Free Delivery Above ₹599",
    desc: "Automatic free morning delivery within our 25 km Chennai radius on qualifying orders.",
  },
  {
    icon: Gift,
    title: "Social Rewards",
    desc: "Earn ₹500 product credit for Instagram posts or ₹100 OFF for WhatsApp Status shares.",
  },
  {
    icon: Clock,
    title: "Morning 6 AM – 8 AM Slot",
    desc: "Order before 9:00 PM previous day for fresh next-morning doorstep delivery.",
  },
];

async function getActiveOffers() {
  try {
    const rows = await db
      .select()
      .from(promotionalOffers)
      .where(eq(promotionalOffers.isActive, true))
      .orderBy(asc(promotionalOffers.sortOrder));
    const now = Date.now();
    return rows.filter((o) => !o.expiresAt || o.expiresAt.getTime() > now);
  } catch (err) {
    console.warn("OffersPage DB load fallback:", err);
    return [];
  }
}

export default async function OffersPage() {
  const activeOffers = await getActiveOffers();

  return (
    <div className="container-page py-6 md:py-10">
      <Breadcrumb
        items={[
          { label: "Home", href: "/" },
          { label: "Offers & Coupons" },
        ]}
      />

      <div className="mb-8">
        <span className="chip bg-emerald-100 text-emerald-900 border border-emerald-300 font-extrabold text-xs inline-flex items-center gap-1.5 shadow-xs mb-2">
          <Sparkles size={13} className="text-emerald-700" />
          ACTIVE PROMOTIONS &amp; REWARDS
        </span>
        <h1 className="text-3xl font-extrabold tracking-tight md:text-4xl text-ink">
          VeggieFlick Offers &amp; Coupons
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-600">
          Apply active promo codes at checkout, unlock automatic free delivery above ₹599, or claim exclusive Instagram &amp; WhatsApp Status rewards below.
        </p>
      </div>

      {/* All Live Offers */}
      <div className="grid gap-5 md:grid-cols-2">
        {activeOffers.map((offer) => {
          const isReward = offer.key === "instagram_reward" || offer.key === "whatsapp_reward";
          const badge = offer.isProductCredit
            ? `₹${Number(offer.discountValue)} PRODUCT CREDIT`
            : offer.discountType === "free_delivery"
              ? "AUTO FREE DELIVERY"
              : offer.discountType === "percentage"
                ? `${Number(offer.discountValue)}% OFF`
                : Number(offer.discountValue) > 0
                  ? `${formatINR(offer.discountValue)} OFF`
                  : "COMPLIMENTARY GIFT";

          return (
            <div
              key={offer.id}
              className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm hover:shadow-xl transition-all flex flex-col justify-between relative overflow-hidden"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <span className="chip bg-amber-100 text-amber-900 border border-amber-300 font-extrabold text-[10px] tracking-wider uppercase">
                    {badge}
                  </span>
                  {Number(offer.minOrderAmount) > 0 && (
                    <span className="text-xs font-bold text-slate-500">
                      Min Order: {formatINR(offer.minOrderAmount)}
                    </span>
                  )}
                </div>

                <h2 className="text-xl font-black text-ink tracking-tight">{offer.title}</h2>
                <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                  {offer.description || offer.subtitle || "Available for eligible VeggieFlick orders."}
                </p>
              </div>

              <div className="mt-5 pt-4 border-t border-dashed border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {offer.couponCode ? (
                    <span className="rounded-xl border-2 border-dashed border-emerald-700 bg-emerald-50 px-3.5 py-1.5 font-mono font-black text-sm text-emerald-900 tracking-wider">
                      {offer.couponCode}
                    </span>
                  ) : offer.isAutoApply ? (
                    <span className="rounded-xl bg-purple-50 border border-purple-200 px-3 py-1.5 text-xs font-extrabold text-purple-800">
                      Auto-Applied at Checkout
                    </span>
                  ) : (
                    <span className="rounded-xl bg-pink-50 border border-pink-200 px-3 py-1.5 text-xs font-extrabold text-pink-800">
                      {offer.key === "referral" ? "Share Referral Code" : "Unique Code After Approval"}
                    </span>
                  )}
                </div>

                {isReward ? (
                  <a
                    href="#claim-rewards"
                    className="btn btn-primary btn-sm bg-emerald-800 hover:bg-emerald-900 text-white font-extrabold text-xs px-4 rounded-xl shadow-xs inline-flex items-center gap-1.5"
                  >
                    <span>Claim Reward</span>
                    <ArrowRight size={13} />
                  </a>
                ) : offer.key === "referral" ? (
                  <Link
                    href="/account"
                    className="btn btn-primary btn-sm bg-emerald-800 hover:bg-emerald-900 text-white font-extrabold text-xs px-4 rounded-xl shadow-xs inline-flex items-center gap-1.5"
                  >
                    <span>My Referral Code</span>
                    <ArrowRight size={13} />
                  </Link>
                ) : (
                  <Link
                    href="/checkout"
                    className="btn btn-primary btn-sm bg-emerald-800 hover:bg-emerald-900 text-white font-extrabold text-xs px-4 rounded-xl shadow-xs inline-flex items-center gap-1.5"
                  >
                    <span>Shop &amp; Apply</span>
                    <ArrowRight size={13} />
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Customer Instagram & WhatsApp Status Submission Forms */}
      <RewardSubmissionSection />

      {/* Perks */}
      <div className="mt-10 rounded-3xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/50 via-teal-50/30 to-amber-50/40 p-6 md:p-8">
        <h2 className="text-xl font-extrabold text-ink tracking-tight mb-5 flex items-center gap-2">
          <Tag className="text-emerald-700" size={20} />
          More Ways To Save Every Day
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PERKS.map((perk) => (
            <div key={perk.title} className="rounded-2xl bg-white p-4.5 border border-slate-200/90 shadow-xs">
              <perk.icon className="text-emerald-700 mb-2.5" size={24} />
              <h3 className="text-sm font-bold text-ink">{perk.title}</h3>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">{perk.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
