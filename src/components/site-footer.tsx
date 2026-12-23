import Link from "next/link";
import { Bike, Clock, Leaf, Mail, MapPin, Phone, ShieldCheck, Sparkles } from "lucide-react";
import { NewsletterForm } from "@/components/newsletter-form";
import { LiveDeliveryBannerText } from "@/components/delivery-banner-text";
import { CookieSettingsButton } from "@/components/analytics/cookie-settings-button";

const SHOP_LINKS = [
  { label: "Chopped Vegetables", href: "/shop?category=chopped-vegetables" },
  { label: "Chopped Fruits", href: "/shop?category=chopped-fruits" },
  { label: "Sprouts (Pre-Order)", href: "/shop?category=sprouts" },
  { label: "Combo Kits", href: "/shop?category=combos" },
  { label: "Fruit Salad", href: "/shop?category=fruit-salad" },
  { label: "Sprouts Salads", href: "/shop?category=sprouts-salads" },
  { label: "Vegetables Salads", href: "/shop?category=vegetables-salads" },
];

const COMPANY_LINKS = [
  { label: "Offers & Coupons", href: "/offers" },
  { label: "About Us", href: "/about" },
  { label: "Contact Us", href: "/contact" },
  { label: "KK Nagar Hub Quality Promise", href: "/about" },
  { label: "Weekly Subscriptions", href: "/subscriptions" },
];

const HELP_LINKS = [
  { label: "Contact Us", href: "/contact" },
  { label: "Help & FAQ Centre", href: "/help" },
  { label: "Track Your Order", href: "/orders" },
  { label: "Delivery Policy", href: "/legal/delivery" },
  { label: "Refund & Cancellation", href: "/legal/refund" },
  { label: "Privacy Policy", href: "/legal/privacy" },
  { label: "Terms & Conditions", href: "/legal/terms" },
];

export function SiteFooter() {
  return (
    <footer className="mt-20 border-t border-line bg-white">
      <div className="container-page grid gap-10 py-14 md:grid-cols-2 lg:grid-cols-5">
        {/* Brand */}
        <div className="lg:col-span-2">
          <Link href="/" className="inline-block">
            <img src="/logo.png" alt="VeggieFlick - Easy Cook" className="h-14 w-auto object-contain" />
          </Link>
          <p className="mt-3 max-w-sm text-[13px] leading-relaxed text-muted">
            Freshly cut vegetables delivered across Chennai within a 25 km radius of K.K. Nagar.
            Order by 9 PM previous day for next-day 6 AM – 8 AM morning delivery.
          </p>
          <div className="mt-5 grid gap-2 text-[13px] text-muted">
            <p className="flex items-start gap-2">
              <MapPin size={16} strokeWidth={1.6} className="text-emerald-700 shrink-0 mt-0.5" />
              <span><strong>Address:</strong> No.1128, New No.51, 75th Street, 12th Sector, K.K. Nagar, Chennai - 600078</span>
            </p>
            <p className="flex items-center gap-2">
              <Phone size={14} strokeWidth={1.6} className="text-emerald-700 shrink-0" /> +91 98405 32826
            </p>
            <p className="flex items-center gap-2">
              <Mail size={14} strokeWidth={1.6} className="text-emerald-700 shrink-0" /> veggieflick@gmail.com
            </p>
            <p className="flex items-center gap-2 text-emerald-800 font-bold">
              <Clock size={14} className="text-emerald-700 shrink-0" />
              <span><strong>Order Cut-Off:</strong> 9:00 PM · <strong>Delivery:</strong> 6:00 AM – 8:00 AM</span>
            </p>
          </div>

          {/* Social Icons & WhatsApp Quick Link */}
          <div className="mt-5 flex items-center gap-3">
            <a
              href="https://wa.me/919840532826?text=Hi%20VeggieFlick!%20I%20want%20to%20place%20an%20order."
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-9 items-center gap-2 rounded-full bg-emerald-600 px-3.5 text-white font-bold text-xs transition-transform hover:scale-105 shadow-xs"
              title="Chat on WhatsApp"
            >
              <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24">
                <path d="M12.012 2c-5.506 0-9.989 4.478-9.99 9.984 0 1.758.459 3.474 1.33 4.982l-1.413 5.163 5.285-1.386c1.455.794 3.09 1.213 4.784 1.214h.004c5.505 0 9.988-4.478 9.989-9.985 0-2.668-1.038-5.176-2.924-7.062-1.887-1.886-4.395-2.924-7.065-2.924zm0 18.232h-.003c-1.493 0-2.957-.401-4.233-1.157l-.304-.18-3.147.825.84-3.067-.197-.314c-.832-1.325-1.272-2.862-1.272-4.437 0-4.509 3.67-8.178 8.18-8.178 2.184 0 4.238.85 5.783 2.396 1.545 1.545 2.395 3.6 2.394 5.784 0 4.51-3.669 8.18-8.177 8.18z"/>
              </svg>
              WhatsApp Support
            </a>
          </div>
        </div>

        {/* Links */}
        <nav aria-label="Shop">
          <h2 className="mb-4 text-[12px] font-bold tracking-widest text-emerald-800 uppercase">Aisles</h2>
          <ul className="grid gap-2.5 text-[13px]">
            {SHOP_LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="text-ink transition-colors hover:text-emerald-700">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Company">
          <h2 className="mb-4 text-[12px] font-bold tracking-widest text-emerald-800 uppercase">Hub & Offers</h2>
          <ul className="grid gap-2.5 text-[13px]">
            {COMPANY_LINKS.map((l) => (
              <li key={l.label}>
                <Link href={l.href} className="text-ink transition-colors hover:text-emerald-700">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        {/* Help & Secure Payments Card */}
        <div className="flex flex-col gap-4">
          <nav aria-label="Help">
            <h2 className="mb-4 text-[12px] font-bold tracking-widest text-emerald-800 uppercase">Help & Support</h2>
            <ul className="grid gap-2.5 text-[13px]">
              {HELP_LINKS.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="text-ink transition-colors hover:text-emerald-700">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Secure Razorpay Checkout Badge */}
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-3.5 text-center">
            <p className="text-[11px] font-extrabold text-emerald-950 uppercase tracking-wider">Secure Payments</p>
            <p className="mt-1.5 text-[11px] font-semibold text-emerald-900">
              Razorpay UPI, GPay, PhonePe, Cards, Net Banking & COD
            </p>
          </div>
        </div>
      </div>

      {/* Subscribed Customer Offers Notice Banner */}
      <div className="border-t border-line bg-gradient-to-r from-emerald-900 via-slate-900 to-teal-950 py-2.5 text-white">
        <div className="container-page flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
          <span className="flex items-center gap-1.5 text-emerald-300">
            <Sparkles size={14} className="text-emerald-400 shrink-0" /> <strong>Subscription Notice:</strong> Offers and promotions will be notified to subscribed customers via WhatsApp & SMS.
          </span>
          <Link href="/subscriptions" className="underline hover:text-emerald-200 text-[11px] font-bold">
            Subscribe Now →
          </Link>
        </div>
      </div>

      <div className="border-t border-line bg-slate-900 py-3 text-white">
        <div className="container-page flex flex-wrap items-center justify-between gap-4 text-xs">
          <span className="text-[11px] font-bold text-slate-200">
            Order by 9:00 PM previous day · Morning delivery 6:00 AM – 8:00 AM
          </span>
          <span className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-400">
            <MapPin size={13} className="text-emerald-400 shrink-0" /> <LiveDeliveryBannerText />
          </span>
        </div>
      </div>

      <div className="border-t border-line bg-surface">
        <div className="container-page flex flex-wrap items-center justify-center gap-x-8 gap-y-3 py-4 text-[12px] font-medium text-muted">
          <span className="flex items-center gap-1.5">
            <Bike size={13} strokeWidth={1.6} className="text-emerald-700" /> Standard Delivery Fee + Cutting & Packing Fee
          </span>
          <span className="flex items-center gap-1.5">
            <ShieldCheck size={13} strokeWidth={1.6} className="text-emerald-700" /> Transparent Market Rate Produce
          </span>
          <span className="flex items-center gap-1.5">
            <Leaf size={13} strokeWidth={1.6} className="text-emerald-700" /> FSSAI Reg. No.: 22426545000536
          </span>
        </div>
      </div>

      <div className="border-t border-line">
        <div className="container-page flex flex-col items-center justify-between gap-2 py-4 text-[11px] text-muted md:flex-row">
          <p>© {new Date().getFullYear()} VeggieFlick. All rights reserved.</p>
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
            <p>No.1128, New No.51, 75th Street, 12th Sector, K.K. Nagar, Chennai - 600078 · FSSAI: 22426545000536</p>
            <span aria-hidden>·</span>
            <CookieSettingsButton />
          </div>
        </div>
      </div>
    </footer>
  );
}

