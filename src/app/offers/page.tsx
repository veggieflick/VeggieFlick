import type { Metadata } from "next";
import Link from "next/link";
import { Tag, Sparkles, Gift, ArrowRight, Clock, Bike, Leaf } from "lucide-react";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { coupons } from "@/db/schema";
import { FALLBACK_COUPONS } from "@/lib/data/fallback-content";
import { Breadcrumb } from "@/components/ui/primitives";
import { formatINR } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Special Offers & Coupons — VeggieFlick Chennai",
  description: "Save on fresh cut vegetables, recipe meal kits, pre-cut fruit bowls and healthy sprouts across KK Nagar and Chennai.",
  alternates: { canonical: "/offers" },
};

const PERKS = [
  {
    icon: Leaf,
    title: "Zero Waste Cooking",
    desc: "Save 20-30 minutes of prep every morning with 100% usable washed and cut produce.",
  },
  {
    icon: Bike,
    title: "Transparent Delivery Pricing",
    desc: "Consistent per-order delivery fee across our 25 km Chennai radius (configured live from KK Nagar Hub).",
  },
  {
    icon: Gift,
    title: "Surprise Scratch Card",
    desc: "Win discount coupons or cashback on every completed order with our digital scratch card.",
  },
  {
    icon: Clock,
    title: "Convenient Delivery Slots",
    desc: "Early morning 6:00 AM slots and evening slots tailored to your cooking schedule.",
  },
];

async function getActiveOffers() {
  try {
    const rows = await db
      .select({
        couponCode: coupons.couponCode,
        title: coupons.title,
        description: coupons.description,
        discountType: coupons.discountType,
        discountValue: coupons.discountValue,
        minimumOrderAmount: coupons.minimumOrderAmount,
        maximumDiscount: coupons.maximumDiscount,
        expiryDate: coupons.expiryDate,
      })
      .from(coupons)
      .where(and(eq(coupons.status, "active"), gt(coupons.expiryDate, new Date())))
      .orderBy(coupons.minimumOrderAmount);
    if (rows && rows.length > 0) return rows;
  } catch (err) {
    console.warn("OffersPage DB load fallback:", err);
  }
  return FALLBACK_COUPONS;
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

      {/* Header */}
      <div className="mb-8">
        <span className="chip bg-emerald-100 text-emerald-900 border border-emerald-300 font-extrabold text-xs inline-flex items-center gap-1.5 shadow-xs mb-2">
          <Sparkles size={13} className="text-emerald-700" />
          ACTIVE PROMOTIONS & DEALS
        </span>
        <h1 className="text-3xl font-extrabold tracking-tight md:text-4xl text-ink">
          VeggieFlick Offers & Coupons
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-600">
          Apply any of these active coupon codes in your basket before checkout to unlock instant savings.
        </p>
      </div>

      {/* Coupon Grid */}
      <div className="grid gap-5 md:grid-cols-2 mb-12">
        {activeOffers.map((offer) => {
          const badge =
            offer.discountType === "free_delivery"
              ? "FREE DELIVERY COUPON"
              : offer.discountType === "percentage"
                ? `${Number(offer.discountValue)}% OFF`
                : `${formatINR(offer.discountValue)} OFF`;
          return (
            <div
              key={offer.couponCode}
              className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm hover:shadow-xl transition-all flex flex-col justify-between relative overflow-hidden"
            >
              <div className="relative z-10">
                <div className="flex items-center justify-between mb-3">
                  <span className="chip bg-amber-100 text-amber-900 border border-amber-300 font-extrabold text-[10px] tracking-wider uppercase">
                    {badge}
                  </span>
                  <span className="text-xs font-bold text-slate-500">
                    Min Order: {formatINR(offer.minimumOrderAmount)}
                  </span>
                </div>

                <h2 className="text-xl font-black text-ink tracking-tight">{offer.title}</h2>
                <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                  {offer.description || "Apply this code in your basket for instant savings."}
                </p>
              </div>

              <div className="mt-5 pt-4 border-t border-dashed border-slate-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="rounded-xl border-2 border-dashed border-emerald-700 bg-emerald-50 px-3.5 py-1.5 font-mono font-black text-sm text-emerald-900 tracking-wider">
                    {offer.couponCode}
                  </span>
                  {offer.maximumDiscount && (
                    <span className="text-[11px] font-bold text-slate-500 hidden sm:inline">
                      Up to {formatINR(offer.maximumDiscount)}
                    </span>
                  )}
                </div>

                <Link
                  href="/cart"
                  className="btn btn-primary btn-sm bg-emerald-800 hover:bg-emerald-900 text-white font-extrabold text-xs px-4 rounded-xl shadow-xs inline-flex items-center gap-1.5"
                >
                  <span>Apply in Basket</span>
                  <ArrowRight size={13} />
                </Link>
              </div>
            </div>
          );
        })}
      </div>

      {/* Why Shop With Us Perks */}
      <div className="rounded-3xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/50 via-teal-50/30 to-amber-50/40 p-6 md:p-8">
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
