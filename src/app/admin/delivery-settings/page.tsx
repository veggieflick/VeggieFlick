"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Truck,
  MapPin,
  Clock,
  ShieldCheck,
  Zap,
  UserCheck,
  CloudRain,
  Loader2,
} from "lucide-react";
import { useApp } from "@/components/providers";

type DbSlot = {
  id: string;
  slotName: string;
  startTime: string;
  endTime: string;
  maximumOrders: number;
  bookedOrders: number;
  status: "active" | "inactive" | "draft" | "deleted";
};

type DbPartner = {
  id: string;
  fullName: string;
  phone: string;
  vehicleType: string;
  vehicleNumber: string;
  isOnline: boolean;
  rating: string;
  status: string;
};

export default function AdminDeliverySettingsPage() {
  const { notify } = useApp();
  const [slots, setSlots] = useState<DbSlot[]>([]);
  const [partners, setPartners] = useState<DbPartner[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [coverageRadius, setCoverageRadius] = useState(25);
  const [cuttingFee, setCuttingFee] = useState(15);
  const [packingFee, setPackingFee] = useState(10);
  const [standardDeliveryFee, setStandardDeliveryFee] = useState(30);
  const [isRainSurgeActive, setIsRainSurgeActive] = useState(false);
  const [rainSurgeFee, setRainSurgeFee] = useState(25);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/admin/delivery", { cache: "no-store" });
      const json = await res.json();
      if (json?.success && json.data) {
        setSlots(json.data.slots || []);
        setPartners(json.data.partners || []);
        if (json.data.config) {
          setCoverageRadius(Number(json.data.config.coverageRadius ?? 25));
          setCuttingFee(Number(json.data.config.cuttingFee ?? 15));
          setPackingFee(Number(json.data.config.packingFee ?? 10));
          setStandardDeliveryFee(Number(json.data.config.standardDeliveryFee ?? 30));
          setIsRainSurgeActive(Boolean(json.data.config.isRainSurgeActive));
          setRainSurgeFee(Number(json.data.config.rainSurgeFee ?? 25));
        }
      }
    } catch {
      notify("Failed to load delivery settings from DB", "error");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  const handleToggleSlot = async (slot: DbSlot) => {
    const nextStatus = slot.status === "active" ? "inactive" : "active";
    try {
      const res = await fetch("/api/v1/admin/delivery", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slotUpdate: { id: slot.id, status: nextStatus } }),
      });
      const json = await res.json();
      if (json?.success) {
        setSlots((prev) => prev.map((s) => (s.id === slot.id ? { ...s, status: nextStatus } : s)));
        notify(`Slot "${slot.slotName}" ${nextStatus === "active" ? "opened" : "locked"}!`);
      }
    } catch {
      notify("Failed to update slot status", "error");
    }
  };

  const handleCapacityChange = async (id: string, newMax: number) => {
    setSlots((prev) => prev.map((s) => (s.id === id ? { ...s, maximumOrders: newMax } : s)));
    await fetch("/api/v1/admin/delivery", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slotUpdate: { id, maximumOrders: newMax } }),
    }).catch(() => undefined);
  };

  const handleSaveSettings = async (overrideSurge?: boolean) => {
    setSaving(true);
    const surgeState = overrideSurge !== undefined ? overrideSurge : isRainSurgeActive;
    try {
      const res = await fetch("/api/v1/admin/delivery", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          config: {
            coverageRadius,
            cuttingFee,
            packingFee,
            standardDeliveryFee,
            isRainSurgeActive: surgeState,
            rainSurgeFee,
          },
        }),
      });
      const json = await res.json();
      setSaving(false);
      if (json?.success) {
        notify("Delivery Hub configuration saved to PostgreSQL!");
      } else {
        notify(json?.error?.message || "Failed to save delivery config", "error");
      }
    } catch {
      setSaving(false);
      notify("Network error saving delivery config", "error");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">K.K. Nagar Hub Delivery & Fleet Settings</h1>
          <p className="text-sm text-slate-500">
            Configure live delivery slots, surge rules, and fleet roster synced with checkout.
          </p>
        </div>
        <button
          onClick={() => void handleSaveSettings()}
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700 disabled:opacity-50"
        >
          {saving ? <Loader2 size={18} className="animate-spin" /> : <ShieldCheck size={18} />}
          Save Delivery Config
        </button>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <MapPin className="h-5 w-5 text-brand-600" />
            <h2 className="font-bold text-slate-900">Hub Coverage & Fees</h2>
          </div>
          <div className="space-y-4 text-sm">
            <div>
              <div className="flex justify-between font-semibold text-slate-700 mb-1">
                <span>Max Delivery Radius</span>
                <span className="text-brand-700 font-bold">{coverageRadius} km</span>
              </div>
              <input
                type="range"
                min="1"
                max="35"
                value={coverageRadius}
                onChange={(e) => setCoverageRadius(Number(e.target.value))}
                className="w-full accent-brand-600 cursor-pointer"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Cutting & Preparation Fee</label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-slate-400 font-bold">₹</span>
                <input
                  type="number"
                  value={cuttingFee}
                  onChange={(e) => setCuttingFee(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 pl-8 pr-3 py-2 text-slate-900 font-bold"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Hygienic Packing Fee</label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-slate-400 font-bold">₹</span>
                <input
                  type="number"
                  value={packingFee}
                  onChange={(e) => setPackingFee(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 pl-8 pr-3 py-2 text-slate-900 font-bold"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Base Delivery Fee (₹30–₹100)</label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-slate-400 font-bold">₹</span>
                <input
                  type="number"
                  value={standardDeliveryFee}
                  onChange={(e) => setStandardDeliveryFee(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 pl-8 pr-3 py-2 text-slate-900 font-bold"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <CloudRain className="h-5 w-5 text-blue-600" />
            <h2 className="font-bold text-slate-900">Chennai Weather & Surge</h2>
          </div>
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between p-3 bg-blue-50 rounded-xl border border-blue-100">
              <div>
                <p className="font-bold text-blue-900">Chennai Monsoon Rain Surge</p>
                <p className="text-xs text-blue-700">Add ₹{rainSurgeFee} at checkout during heavy rain</p>
              </div>
              <input
                type="checkbox"
                checked={isRainSurgeActive}
                onChange={(e) => {
                  const next = e.target.checked;
                  setIsRainSurgeActive(next);
                  void handleSaveSettings(next);
                }}
                className="h-5 w-5 rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Surge Fee Amount (₹)</label>
              <input
                type="number"
                value={rainSurgeFee}
                onChange={(e) => setRainSurgeFee(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900 font-bold"
              />
            </div>

            <div className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800 border border-amber-200 flex items-start gap-2">
              <Zap className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
              <span>When enabled, surge fee automatically applies to live checkout calculations.</span>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3 mb-4">
              <Truck className="h-5 w-5 text-brand-600" />
              <h2 className="font-bold text-slate-900">Fleet Overview</h2>
            </div>
            <div className="space-y-3">
              <div className="flex justify-between items-center text-sm p-2.5 bg-slate-50 rounded-xl">
                <span className="text-slate-600 font-medium">Online Riders</span>
                <span className="font-bold text-emerald-600">
                  {partners.filter((d) => d.isOnline).length} online
                </span>
              </div>
              <div className="flex justify-between items-center text-sm p-2.5 bg-slate-50 rounded-xl">
                <span className="text-slate-600 font-medium">Total Registered Fleet</span>
                <span className="font-bold text-blue-600">{partners.length} partners</span>
              </div>
              <div className="flex justify-between items-center text-sm p-2.5 bg-slate-50 rounded-xl">
                <span className="text-slate-600 font-medium">Active Delivery Slots</span>
                <span className="font-bold text-slate-900">
                  {slots.filter((s) => s.status === "active").length} slots
                </span>
              </div>
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100">
            <span className="text-xs text-slate-500">Hub: 50, 51st St, 9th Sector, K.K. Nagar</span>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="border-b border-slate-100 px-6 py-4 flex items-center justify-between">
          <h2 className="font-bold text-slate-900 flex items-center gap-2">
            <Clock size={18} className="text-brand-600" /> Live Delivery Slots (Database)
          </h2>
          <span className="text-xs text-slate-500 font-medium">{slots.length} configured slots</span>
        </div>
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading slots...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-6 py-3">Time Slot</th>
                  <th className="px-6 py-3">Window</th>
                  <th className="px-6 py-3">Booked / Capacity</th>
                  <th className="px-6 py-3">Capacity Slider</th>
                  <th className="px-6 py-3 text-right">Slot Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                {slots.map((slot) => (
                  <tr key={slot.id} className="hover:bg-slate-50/80 transition">
                    <td className="px-6 py-4 font-bold text-slate-900">{slot.slotName}</td>
                    <td className="px-6 py-4 text-xs text-slate-500">
                      {slot.startTime} – {slot.endTime}
                    </td>
                    <td className="px-6 py-4">
                      <span className="font-bold text-slate-900">{slot.bookedOrders}</span> /{" "}
                      <span className="text-brand-700 font-bold">{slot.maximumOrders} orders</span>
                    </td>
                    <td className="px-6 py-4 w-48">
                      <input
                        type="range"
                        min="20"
                        max="300"
                        step="10"
                        value={slot.maximumOrders}
                        onChange={(e) => void handleCapacityChange(slot.id, Number(e.target.value))}
                        className="w-full accent-brand-600 cursor-pointer"
                      />
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button
                        onClick={() => void handleToggleSlot(slot)}
                        className={`px-3 py-1 rounded-full text-xs font-bold transition ${
                          slot.status === "active"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {slot.status === "active" ? "Open for Booking" : "Slot Locked"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="border-b border-slate-100 px-6 py-4 flex items-center justify-between">
          <h2 className="font-bold text-slate-900 flex items-center gap-2">
            <UserCheck size={18} className="text-brand-600" /> Registered Delivery Partners (Database)
          </h2>
          <span className="text-xs text-slate-500 font-medium">{partners.length} drivers registered</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
              <tr>
                <th className="px-6 py-3">Driver Name</th>
                <th className="px-6 py-3">Vehicle</th>
                <th className="px-6 py-3">Rating</th>
                <th className="px-6 py-3 text-right">Live Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
              {partners.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-8 text-center text-xs text-slate-400">
                    No delivery partners in database yet.
                  </td>
                </tr>
              ) : (
                partners.map((drv) => (
                  <tr key={drv.id} className="hover:bg-slate-50/80 transition">
                    <td className="px-6 py-4">
                      <p className="font-bold text-slate-900">{drv.fullName}</p>
                      <p className="text-xs text-slate-500">{drv.phone}</p>
                    </td>
                    <td className="px-6 py-4 text-xs">
                      {drv.vehicleType} ({drv.vehicleNumber})
                    </td>
                    <td className="px-6 py-4 text-xs font-bold">{drv.rating} ★</td>
                    <td className="px-6 py-4 text-right">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${
                          drv.isOnline ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {drv.isOnline ? "Online" : "Offline"}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
