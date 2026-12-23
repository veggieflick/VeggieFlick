"use client";

import { OPEN_CONSENT_EVENT } from "@/components/analytics/consent-banner";

export function CookieSettingsButton() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_CONSENT_EVENT))}
      className="text-[11px] font-semibold text-slate-600 underline-offset-2 hover:text-emerald-800 hover:underline"
    >
      Cookie Settings
    </button>
  );
}
