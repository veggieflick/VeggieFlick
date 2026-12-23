"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ShieldCheck, SlidersHorizontal, X } from "lucide-react";

export const CONSENT_STORAGE_KEY = "vf_consent_v1";
export const OPEN_CONSENT_EVENT = "vf:open-consent-settings";

type ConsentChoice = {
  analytics: boolean;
  marketing: boolean;
  updatedAt: string;
};

type ConsentWindow = Window & {
  dataLayer?: Array<Record<string, unknown>>;
  gtag?: (...args: unknown[]) => void;
  __vfConsent?: { analytics: boolean; marketing: boolean };
};

export function applyConsentChoice(analytics: boolean, marketing: boolean): void {
  if (typeof window === "undefined") return;
  const choice: ConsentChoice = {
    analytics,
    marketing,
    updatedAt: new Date().toISOString(),
  };

  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(choice));
  } catch {
    // ignore storage errors in restricted browsing modes
  }

  const win = window as ConsentWindow;
  win.dataLayer = win.dataLayer || [];
  win.gtag = win.gtag || ((...args: unknown[]) => win.dataLayer!.push({ ...args }));
  win.__vfConsent = { analytics, marketing };

  win.gtag("consent", "update", {
    analytics_storage: analytics ? "granted" : "denied",
    ad_storage: marketing ? "granted" : "denied",
    ad_user_data: marketing ? "granted" : "denied",
    ad_personalization: marketing ? "granted" : "denied",
  });

  // Custom GTM event so Meta Pixel and other marketing tags only fire when consent_marketing === true.
  win.dataLayer.push({
    event: "vf_consent_update",
    consent_analytics: analytics,
    consent_marketing: marketing,
  });
}

export function ConsentBanner() {
  const [visible, setVisible] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [analytics, setAnalytics] = useState(true);
  const [marketing, setMarketing] = useState(true);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
      if (!raw) {
        setVisible(true);
      } else {
        const parsed = JSON.parse(raw) as Partial<ConsentChoice>;
        setAnalytics(Boolean(parsed.analytics));
        setMarketing(Boolean(parsed.marketing));
      }
    } catch {
      setVisible(true);
    }

    const handleOpen = () => {
      try {
        const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<ConsentChoice>;
          setAnalytics(Boolean(parsed.analytics));
          setMarketing(Boolean(parsed.marketing));
        }
      } catch {
        // ignore
      }
      setShowPrefs(true);
      setVisible(true);
    };

    window.addEventListener(OPEN_CONSENT_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_CONSENT_EVENT, handleOpen);
  }, []);

  if (!visible) return null;

  const choose = (nextAnalytics: boolean, nextMarketing: boolean) => {
    setAnalytics(nextAnalytics);
    setMarketing(nextMarketing);
    applyConsentChoice(nextAnalytics, nextMarketing);
    setShowPrefs(false);
    setVisible(false);
  };

  return (
    <div
      role="dialog"
      aria-label="Cookie and privacy preferences"
      className="fixed bottom-20 left-3 right-3 z-[90] mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-2xl backdrop-blur-md md:bottom-5 md:left-6 md:right-6 md:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-800">
            <ShieldCheck size={17} aria-hidden />
          </span>
          <div>
            <p className="text-sm font-extrabold text-ink">Cookie & Privacy Choices</p>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
              We use essential cookies for your basket and login. With your permission, we also enable
              analytics (GA4) and marketing tags (Meta Pixel) to improve our service and offers. See our{" "}
              <Link href="/legal/privacy" className="font-semibold text-emerald-800 underline">
                Privacy Policy
              </Link>
              .
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => choose(false, false)}
          aria-label="Decline optional cookies"
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X size={16} />
        </button>
      </div>

      {showPrefs && (
        <div className="mt-3 grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
          <label className="flex items-center justify-between gap-3">
            <span>
              <strong className="text-ink">Essential cookies</strong>
              <span className="block text-[11px] text-muted">Required for cart, checkout, and login</span>
            </span>
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
              Always on
            </span>
          </label>
          <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-slate-200 pt-2">
            <span>
              <strong className="text-ink">Analytics (GA4)</strong>
              <span className="block text-[11px] text-muted">Anonymous page & shopping flow stats</span>
            </span>
            <input
              type="checkbox"
              checked={analytics}
              onChange={(e) => setAnalytics(e.target.checked)}
              className="h-4 w-4 accent-emerald-700"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-slate-200 pt-2">
            <span>
              <strong className="text-ink">Marketing (Meta Pixel / Ads)</strong>
              <span className="block text-[11px] text-muted">Ad performance & offer measurement</span>
            </span>
            <input
              type="checkbox"
              checked={marketing}
              onChange={(e) => setMarketing(e.target.checked)}
              className="h-4 w-4 accent-emerald-700"
            />
          </label>
        </div>
      )}

      <div className="mt-3.5 flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setShowPrefs((prev) => !prev)}
          className="btn btn-ghost btn-sm text-xs font-semibold text-slate-700"
        >
          <SlidersHorizontal size={13} aria-hidden />
          {showPrefs ? "Hide options" : "Customize"}
        </button>
        <button
          type="button"
          onClick={() => choose(false, false)}
          className="btn btn-outline btn-sm text-xs font-bold"
        >
          Reject All
        </button>
        {showPrefs ? (
          <button
            type="button"
            onClick={() => choose(analytics, marketing)}
            className="btn btn-primary btn-sm bg-emerald-800 text-xs font-bold hover:bg-emerald-900"
          >
            Save Preferences
          </button>
        ) : (
          <button
            type="button"
            onClick={() => choose(true, true)}
            className="btn btn-primary btn-sm bg-emerald-800 text-xs font-bold hover:bg-emerald-900"
          >
            Accept All
          </button>
        )}
      </div>
    </div>
  );
}
