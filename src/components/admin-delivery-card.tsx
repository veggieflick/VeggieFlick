"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Loader2, MapPin, Route, Save, Truck } from "lucide-react";
import { useApp } from "@/components/providers";
import type { DeliveryChargeConfig } from "@/lib/delivery-slabs";

export function AdminDeliveryCard({
  initialConfig,
}: {
  initialConfig: DeliveryChargeConfig;
}) {
  const router = useRouter();
  const { notify } = useApp();
  const [deliveryCharge, setDeliveryCharge] = useState<number>(
    initialConfig.defaultDeliveryCharge,
  );
  const [coverageRadius, setCoverageRadius] = useState<number>(
    initialConfig.coverageRadius,
  );
  const [isKmBasedPricingEnabled, setIsKmBasedPricingEnabled] = useState<boolean>(
    initialConfig.isKmBasedPricingEnabled,
  );
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedOk(false);
    try {
      const res = await fetch("/api/v1/admin/delivery", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          config: {
            coverageRadius,
            cuttingFee: initialConfig.cuttingFee,
            packingFee: initialConfig.packingFee,
            defaultDeliveryCharge: Math.max(0, Number(deliveryCharge) || 0),
            standardDeliveryFee: Math.max(0, Number(deliveryCharge) || 0),
            isKmBasedPricingEnabled,
            distanceRules: initialConfig.distanceRules,
            isRainSurgeActive: initialConfig.isRainSurgeActive,
            rainSurgeFee: initialConfig.rainSurgeFee,
          },
        }),
      });
      const json = await res.json();
      if (!json?.success) {
        notify(json?.error?.message || "Failed to save delivery charge", "error");
        return;
      }
      setSavedOk(true);
      setTimeout(() => setSavedOk(false), 3000);
      notify(
        isKmBasedPricingEnabled
          ? `Delivery charge & KM radius saved (fallback ₹${deliveryCharge}, ${coverageRadius} km)!`
          : `Delivery charge updated to ₹${deliveryCharge} flat within ${coverageRadius} km across Cart & Checkout!`,
      );
      router.refresh();
    } catch {
      notify("Network error saving delivery charge", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card border border-emerald-200 bg-gradient-to-br from-emerald-50/50 via-white to-teal-50/40 p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
            <Truck className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              Delivery Charge &amp; KM Radius Control
            </h2>
            <p className="text-xs text-muted">
              Same amount shows live in Cart Drawer, Basket Page, Checkout &amp; Store Banner — zero mismatch.
            </p>
          </div>
        </div>

        <Link
          href="/admin/delivery-settings"
          className="btn btn-outline btn-sm text-xs font-bold flex items-center gap-1.5"
        >
          <Route className="h-3.5 w-3.5 text-emerald-700" />
          KM Slabs &amp; Slots →
        </Link>
      </div>

      <form onSubmit={handleSave} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 items-end">
        <label className="grid gap-1">
          <span className="text-xs font-bold text-slate-700">
            Delivery Charge (₹)
          </span>
          <div className="relative">
            <span className="absolute left-3 top-2.5 text-xs font-bold text-slate-400">₹</span>
            <input
              type="number"
              min={0}
              max={10000}
              value={deliveryCharge}
              onChange={(e) => setDeliveryCharge(Math.max(0, Number(e.target.value)))}
              className="w-full rounded-xl border border-emerald-300 bg-white pl-7 pr-3 py-2 text-sm font-black text-emerald-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>
        </label>

        <label className="grid gap-1">
          <span className="text-xs font-bold text-slate-700 flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5 text-emerald-700" />
            Max Radius (KM)
          </span>
          <input
            type="number"
            min={1}
            max={100}
            value={coverageRadius}
            onChange={(e) => setCoverageRadius(Math.max(1, Number(e.target.value)))}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-900 focus:border-emerald-600 focus:outline-none"
          />
        </label>

        <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={isKmBasedPricingEnabled}
            onChange={(e) => setIsKmBasedPricingEnabled(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-emerald-700 cursor-pointer"
          />
          <div className="leading-tight">
            <span className="block">KM-Based Slabs</span>
            <span className="text-[10px] font-medium text-muted">
              {isKmBasedPricingEnabled
                ? `${initialConfig.distanceRules.length} distance rules active`
                : `Flat ₹${deliveryCharge} across ${coverageRadius} km`}
            </span>
          </div>
        </label>

        <button
          type="submit"
          disabled={saving}
          className="btn btn-primary py-2.5 text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-sm"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : savedOk ? (
            <>
              <Check className="h-4 w-4" /> Saved Live!
            </>
          ) : (
            <>
              <Save className="h-4 w-4" /> Save Delivery Charge
            </>
          )}
        </button>
      </form>

      {isKmBasedPricingEnabled && initialConfig.distanceRules.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold text-slate-600 mr-1">Active KM Rules:</span>
          {initialConfig.distanceRules.map((rule) => (
            <span
              key={rule.id}
              className="rounded-full border border-emerald-200 bg-white px-2.5 py-0.5 text-[11px] font-bold text-emerald-900"
            >
              {rule.minKm}–{rule.maxKm} km: ₹{rule.charge}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
