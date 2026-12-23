import Script from "next/script";

const rawGtmId = process.env.NEXT_PUBLIC_GTM_ID?.trim() ?? "";
export const GTM_ID = /^GTM-[A-Z0-9]+$/i.test(rawGtmId) ? rawGtmId.toUpperCase() : "";

/**
 * Initializes Google Consent Mode v2 defaults (denied until user chooses),
 * restores any saved choice from localStorage, and loads GTM using NEXT_PUBLIC_GTM_ID only.
 * GA4 and Meta Pixel must be configured inside GTM (never hardcoded here).
 */
export function GtmScript() {
  if (!GTM_ID) return null;

  return (
    <Script
      id="gtm-loader"
      strategy="afterInteractive"
      dangerouslySetInnerHTML={{
        __html: `
          window.dataLayer = window.dataLayer || [];
          window.gtag = window.gtag || function(){window.dataLayer.push(arguments);};

          window.gtag('consent', 'default', {
            ad_storage: 'denied',
            ad_user_data: 'denied',
            ad_personalization: 'denied',
            analytics_storage: 'denied',
            wait_for_update: 500
          });

          try {
            var raw = window.localStorage.getItem('vf_consent_v1');
            if (raw) {
              var saved = JSON.parse(raw);
              var analyticsGranted = Boolean(saved && saved.analytics);
              var marketingGranted = Boolean(saved && saved.marketing);
              window.__vfConsent = { analytics: analyticsGranted, marketing: marketingGranted };
              window.gtag('consent', 'update', {
                analytics_storage: analyticsGranted ? 'granted' : 'denied',
                ad_storage: marketingGranted ? 'granted' : 'denied',
                ad_user_data: marketingGranted ? 'granted' : 'denied',
                ad_personalization: marketingGranted ? 'granted' : 'denied'
              });
              window.dataLayer.push({
                event: 'vf_consent_update',
                consent_analytics: analyticsGranted,
                consent_marketing: marketingGranted
              });
            }
          } catch (e) {}

          window.dataLayer.push({'gtm.start': new Date().getTime(), event: 'gtm.js'});
          (function(w,d,s,l,i){
            var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';
            j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;
            f.parentNode.insertBefore(j,f);
          })(window,document,'script','dataLayer','${GTM_ID}');
        `,
      }}
    />
  );
}

/** Standard GTM noscript fallback right after opening <body>. */
export function GtmNoscript() {
  if (!GTM_ID) return null;

  return (
    <noscript>
      <iframe
        src={`https://www.googletagmanager.com/ns.html?id=${GTM_ID}`}
        height="0"
        width="0"
        style={{ display: "none", visibility: "hidden" }}
        title="Google Tag Manager"
      />
    </noscript>
  );
}
