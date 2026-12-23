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
  Plus,
  Pencil,
  Trash2,
  Check,
  X,
  AlertCircle,
  Route,
} from "lucide-react";
import { useApp } from "@/components/providers";
import {
  DEFAULT_DELIVERY_CHARGE,
  SAMPLE_DISTANCE_RULES,
  validateAndSortDistanceRules,
  type DeliveryChargeConfig,
  type DistanceChargeRule,
} from "@/lib/delivery-slabs";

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
  const [defaultDeliveryCharge, setDefaultDeliveryCharge] = useState(DEFAULT_DELIVERY_CHARGE);
  const [isKmBasedPricingEnabled, setIsKmBasedPricingEnabled] = useState(false);
  const [distanceRules, setDistanceRules] = useState<DistanceChargeRule[]>([]);
  const [isRainSurgeActive, setIsRainSurgeActive] = useState(false);
  const [rainSurgeFee, setRainSurgeFee] = useState(25);

  // Add rule form state
  const [newMinKm, setNewMinKm] = useState("");
  const [newMaxKm, setNewMaxKm] = useState("");
  const [newCharge, setNewCharge] = useState("");
  const [ruleError, setRuleError] = useState<string | null>(null);

  // Edit rule state
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [editMinKm, setEditMinKm] = useState("");
  const [editMaxKm, setEditMaxKm] = useState("");
  const [editCharge, setEditCharge] = useState("");

  const applyConfigState = useCallback((cfg: Partial<DeliveryChargeConfig>) => {
    setCoverageRadius(Number(cfg.coverageRadius ?? 25));
    setCuttingFee(Number(cfg.cuttingFee ?? 15));
    setPackingFee(Number(cfg.packingFee ?? 10));
    setDefaultDeliveryCharge(
      cfg.defaultDeliveryCharge !== undefined && Number.isFinite(Number(cfg.defaultDeliveryCharge))
        ? Number(cfg.defaultDeliveryCharge)
        : DEFAULT_DELIVERY_CHARGE,
    );
    setIsKmBasedPricingEnabled(Boolean(cfg.isKmBasedPricingEnabled));
    setDistanceRules(Array.isArray(cfg.distanceRules) ? cfg.distanceRules : []);
    setIsRainSurgeActive(Boolean(cfg.isRainSurgeActive));
    setRainSurgeFee(Number(cfg.rainSurgeFee ?? 25));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/admin/delivery", { cache: "no-store" });
      const json = await res.json();
      if (json?.success && json.data) {
        setSlots(json.data.slots || []);
        setPartners(json.data.partners || []);
        if (json.data.config) {
          applyConfigState(json.data.config as Partial<DeliveryChargeConfig>);
        }
      }
    } catch {
      notify("Failed to load delivery settings from DB", "error");
    } finally {
      setLoading(false);
    }
  }, [notify, applyConfigState]);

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

  const persistConfig = async (
    overrides?: Partial<{
      isRainSurgeActive: boolean;
      isKmBasedPricingEnabled: boolean;
      distanceRules: DistanceChargeRule[];
      defaultDeliveryCharge: number;
    }>,
    successMessage = "Delivery Hub configuration saved to PostgreSQL!",
  ): Promise<boolean> => {
    const nextDefaultCharge = overrides?.defaultDeliveryCharge ?? defaultDeliveryCharge;
    const nextKmEnabled = overrides?.isKmBasedPricingEnabled ?? isKmBasedPricingEnabled;
    const nextRules = overrides?.distanceRules ?? distanceRules;
    const nextSurge = overrides?.isRainSurgeActive ?? isRainSurgeActive;

    const validation = validateAndSortDistanceRules(nextRules);
    if (!validation.valid) {
      setRuleError(validation.error);
      notify(validation.error, "error");
      return false;
    }

    setRuleError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/v1/admin/delivery", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          config: {
            coverageRadius,
            cuttingFee,
            packingFee,
            defaultDeliveryCharge: nextDefaultCharge,
            standardDeliveryFee: nextDefaultCharge,
            isKmBasedPricingEnabled: nextKmEnabled,
            distanceRules: validation.rules,
            isRainSurgeActive: nextSurge,
            rainSurgeFee,
          },
        }),
      });
      const json = await res.json();
      setSaving(false);
      if (json?.success) {
        if (json.data?.config) {
          applyConfigState(json.data.config as Partial<DeliveryChargeConfig>);
        }
        notify(successMessage);
        return true;
      } else {
        const msg = json?.error?.message || "Failed to save delivery config";
        setRuleError(msg);
        notify(msg, "error");
        return false;
      }
    } catch {
      setSaving(false);
      notify("Network error saving delivery config", "error");
      return false;
    }
  };

  const handleSaveSettings = async (overrideSurge?: boolean) => {
    await persistConfig(
      overrideSurge !== undefined ? { isRainSurgeActive: overrideSurge } : undefined,
    );
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newMinKm.trim() === "" || newMaxKm.trim() === "" || newCharge.trim() === "") {
      setRuleError("Please enter Min KM, Max KM, and Delivery Charge.");
      return;
    }

    const candidate: DistanceChargeRule = {
      id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      minKm: Number(newMinKm),
      maxKm: Number(newMaxKm),
      charge: Number(newCharge),
    };

    const validation = validateAndSortDistanceRules([...distanceRules, candidate]);
    if (!validation.valid) {
      setRuleError(validation.error);
      return;
    }

    const saved = await persistConfig(
      { distanceRules: validation.rules },
      `Added rule ${candidate.minKm}–${candidate.maxKm} KM (₹${candidate.charge})`,
    );
    if (saved) {
      setNewMinKm("");
      setNewMaxKm("");
      setNewCharge("");
    }
  };

  const handleStartEdit = (rule: DistanceChargeRule) => {
    setRuleError(null);
    setEditingRuleId(rule.id);
    setEditMinKm(String(rule.minKm));
    setEditMaxKm(String(rule.maxKm));
    setEditCharge(String(rule.charge));
  };

  const handleSaveEdit = async (id: string) => {
    if (editMinKm.trim() === "" || editMaxKm.trim() === "" || editCharge.trim() === "") {
      setRuleError("Please enter Min KM, Max KM, and Delivery Charge.");
      return;
    }

    const updatedList = distanceRules.map((r) =>
      r.id === id
        ? {
            ...r,
            minKm: Number(editMinKm),
            maxKm: Number(editMaxKm),
            charge: Number(editCharge),
          }
        : r,
    );

    const validation = validateAndSortDistanceRules(updatedList);
    if (!validation.valid) {
      setRuleError(validation.error);
      return;
    }

    const saved = await persistConfig(
      { distanceRules: validation.rules },
      "Distance rule updated and saved!",
    );
    if (saved) {
      setEditingRuleId(null);
    }
  };

  const handleDeleteRule = async (id: string) => {
    const nextRules = distanceRules.filter((r) => r.id !== id);
    await persistConfig({ distanceRules: nextRules }, "Distance rule deleted.");
    if (editingRuleId === id) setEditingRuleId(null);
  };

  const handleLoadSampleRules = async () => {
    setRuleError(null);
    await persistConfig(
      { distanceRules: SAMPLE_DISTANCE_RULES },
      "Sample kilometer-based rules loaded and saved!",
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">K.K. Nagar Hub Delivery & Fleet Settings</h1>
          <p className="text-sm text-slate-500">
            Configure live delivery slots, surge rules, kilometer-based pricing, and fleet roster synced with checkout.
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
              <label htmlFor="default-delivery-charge" className="block font-semibold text-slate-700 mb-1">
                Default Delivery Charge (₹)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-slate-400 font-bold">₹</span>
                <input
                  id="default-delivery-charge"
                  type="number"
                  min="0"
                  step="1"
                  value={defaultDeliveryCharge}
                  onChange={(e) => setDefaultDeliveryCharge(Math.max(0, Number(e.target.value)))}
                  className="w-full rounded-xl border border-slate-200 pl-8 pr-3 py-2 text-slate-900 font-bold"
                />
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Used across Cart &amp; Checkout when KM pricing is off or no distance rule matches.
              </p>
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
            <span className="text-xs text-slate-500">Hub: No.1128, New No.51, 75th Street, 12th Sector, K.K. Nagar, Chennai - 600078</span>
          </div>
        </div>
      </div>

      {/* Kilometer-Based Delivery Charges Section */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="border-b border-slate-100 px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <Route size={18} className="text-brand-600" /> Kilometer-Based Delivery Charges
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Customize distance ranges and charges. If disabled or no rule matches, the default charge (₹{defaultDeliveryCharge}) applies.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={isKmBasedPricingEnabled}
                onChange={(e) => {
                  const next = e.target.checked;
                  setIsKmBasedPricingEnabled(next);
                  void persistConfig(
                    { isKmBasedPricingEnabled: next },
                    next
                      ? "Kilometer-based delivery pricing enabled!"
                      : `Kilometer-based pricing disabled — using default ₹${defaultDeliveryCharge}.`,
                  );
                }}
                className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer"
              />
              <span>Enable KM-Based Pricing</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                  isKmBasedPricingEnabled
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-slate-200 text-slate-600"
                }`}
              >
                {isKmBasedPricingEnabled ? "ACTIVE" : "OFF"}
              </span>
            </label>

            {distanceRules.length === 0 && (
              <button
                type="button"
                onClick={() => void handleLoadSampleRules()}
                disabled={saving}
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 transition disabled:opacity-50"
              >
                Load Sample Rules (0–25 KM)
              </button>
            )}
          </div>
        </div>

        <div className="p-6 space-y-5">
          {ruleError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800"
            >
              <AlertCircle size={16} className="shrink-0 text-rose-600" />
              <span>{ruleError}</span>
            </div>
          )}

          {/* Add New Distance Rule Form */}
          <form
            onSubmit={(e) => void handleAddRule(e)}
            className="grid gap-3 sm:grid-cols-4 items-end rounded-xl border border-slate-200 bg-slate-50/70 p-4"
          >
            <div>
              <label htmlFor="rule-min-km" className="block text-xs font-bold text-slate-700 mb-1">
                From Distance (KM)
              </label>
              <input
                id="rule-min-km"
                type="number"
                min="0"
                step="0.1"
                placeholder="e.g. 0"
                value={newMinKm}
                onChange={(e) => {
                  setNewMinKm(e.target.value);
                  if (ruleError) setRuleError(null);
                }}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="rule-max-km" className="block text-xs font-bold text-slate-700 mb-1">
                To Distance (KM)
              </label>
              <input
                id="rule-max-km"
                type="number"
                min="0.1"
                step="0.1"
                placeholder="e.g. 2"
                value={newMaxKm}
                onChange={(e) => {
                  setNewMaxKm(e.target.value);
                  if (ruleError) setRuleError(null);
                }}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="rule-charge" className="block text-xs font-bold text-slate-700 mb-1">
                Delivery Charge (₹)
              </label>
              <input
                id="rule-charge"
                type="number"
                min="0"
                step="1"
                placeholder="e.g. 50"
                value={newCharge}
                onChange={(e) => {
                  setNewCharge(e.target.value);
                  if (ruleError) setRuleError(null);
                }}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-900"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-brand-700 transition disabled:opacity-50"
            >
              <Plus size={15} />
              Add Distance Rule
            </button>
          </form>

          {/* Configured Distance Rules Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Delivery Distance Range</th>
                  <th className="px-4 py-3">Delivery Charge</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {distanceRules.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-8 text-center text-xs text-slate-500">
                      No kilometer rules configured yet. Orders will use the default delivery charge of{" "}
                      <strong className="text-slate-800">₹{defaultDeliveryCharge}</strong>.
                    </td>
                  </tr>
                ) : (
                  distanceRules.map((rule) => {
                    const isEditing = editingRuleId === rule.id;
                    return (
                      <tr key={rule.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          {isEditing ? (
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                min="0"
                                step="0.1"
                                aria-label="Edit min KM"
                                value={editMinKm}
                                onChange={(e) => setEditMinKm(e.target.value)}
                                className="w-24 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-bold"
                              />
                              <span className="text-slate-400">to</span>
                              <input
                                type="number"
                                min="0.1"
                                step="0.1"
                                aria-label="Edit max KM"
                                value={editMaxKm}
                                onChange={(e) => setEditMaxKm(e.target.value)}
                                className="w-24 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-bold"
                              />
                              <span className="text-xs text-slate-500">KM</span>
                            </div>
                          ) : (
                            <span>
                              {rule.minKm}–{rule.maxKm} KM
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-bold text-emerald-700">
                          {isEditing ? (
                            <div className="flex items-center gap-1">
                              <span className="text-slate-400">₹</span>
                              <input
                                type="number"
                                min="0"
                                step="1"
                                aria-label="Edit charge"
                                value={editCharge}
                                onChange={(e) => setEditCharge(e.target.value)}
                                className="w-24 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-bold text-slate-900"
                              />
                            </div>
                          ) : (
                            <span>₹{rule.charge}</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {isEditing ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleSaveEdit(rule.id)}
                                disabled={saving}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-700"
                              >
                                <Check size={13} /> Save
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingRuleId(null);
                                  setRuleError(null);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-bold text-slate-600 hover:bg-slate-100"
                              >
                                <X size={13} /> Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleStartEdit(rule)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                              >
                                <Pencil size={13} /> Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteRule(rule.id)}
                                disabled={saving}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                              >
                                <Trash2 size={13} /> Delete
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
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
