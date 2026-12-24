"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  CreditCard,
  Loader2,
  MapPin,
  Truck,
  Navigation,
  Check,
  Calendar,
  Sparkles,
  ShieldCheck,
  Smartphone,
  Building2,
  Lock,
} from "lucide-react";
import { useApp } from "@/components/providers";
import { useStoreStatus } from "@/components/store-status-context";
import { formatINR } from "@/lib/utils";
import { calculateDeliveryAndPayable, DEFAULT_DELIVERY_CONFIG, type DeliveryChargeConfig } from "@/lib/delivery-slabs";
import { Breadcrumb, EmptyState } from "@/components/ui/primitives";
import { trackBeginCheckout, trackPurchaseOnce } from "@/lib/analytics/datalayer";

/* ------------------------------------------------------------------ */
/* Payment Brand Icons (SVG)                                          */
/* ------------------------------------------------------------------ */

function GooglePayIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 48 48" fill="none">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

function PhonePeIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 100 100" fill="none">
      <rect width="100" height="100" rx="22" fill="#5f259f" />
      <path
        d="M68.5 35.5C68.5 27.5 62 21 54 21H32C30.3 21 29 22.3 29 24V40C29 41.7 30.3 43 32 43H43.5V75C43.5 77.2 45.3 79 47.5 79H54C55.7 79 57 77.7 57 76V51H61.2L70.5 76.5C71.2 78.4 73 79.5 75 79.5H80.5C82.8 79.5 84.3 77.2 83.3 75.1L74.8 52C79.8 48.5 83 42.6 83 36C83 35.8 83 35.7 83 35.5H68.5ZM54 43H43.5V29H54C57.6 29 60.5 31.9 60.5 35.5C60.5 39.1 57.6 42 54 42V43Z"
        fill="#ffffff"
      />
    </svg>
  );
}

function PaytmIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 120 40" fill="none">
      <rect width="120" height="40" rx="8" fill="#002970" />
      <text x="14" y="27" fontFamily="sans-serif" fontWeight="900" fontSize="22" fill="#ffffff" letterSpacing="0.5">
        Pay
      </text>
      <text x="60" y="27" fontFamily="sans-serif" fontWeight="900" fontSize="22" fill="#00BAF2" letterSpacing="0.5">
        tm
      </text>
    </svg>
  );
}

function BhimUpiIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 84 32" fill="none">
      <path d="M12 4L4 28H16L24 4H12Z" fill="#097939" />
      <path d="M22 4L14 28H26L34 4H22Z" fill="#ED7524" />
      <text x="36" y="23" fontFamily="sans-serif" fontWeight="900" fontSize="18" fill="#097939">
        UPI
      </text>
    </svg>
  );
}

function VisaIcon({ className = "h-5 w-8" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 48 32" fill="none">
      <rect width="48" height="32" rx="4" fill="#0d2b85" />
      <text x="8" y="22" fontFamily="sans-serif" fontWeight="900" fontStyle="italic" fontSize="16" fill="#ffffff">
        VISA
      </text>
    </svg>
  );
}

function MastercardIcon({ className = "h-5 w-8" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 48 32" fill="none">
      <rect width="48" height="32" rx="4" fill="#1e293b" />
      <circle cx="20" cy="16" r="10" fill="#EB001B" />
      <circle cx="28" cy="16" r="10" fill="#F79E1B" fillOpacity="0.85" />
    </svg>
  );
}

function RuPayIcon({ className = "h-5 w-8" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 52 32" fill="none">
      <rect width="52" height="32" rx="4" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1" />
      <path d="M8 8L16 24H11L3 8H8Z" fill="#005B9F" />
      <path d="M15 8L23 24H18L10 8H15Z" fill="#F15A24" />
      <text x="23" y="21" fontFamily="sans-serif" fontWeight="900" fontSize="11" fill="#005B9F">
        RuPay
      </text>
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Types & Options                                                    */
/* ------------------------------------------------------------------ */

type Address = {
  id: string;
  addressType: string;
  contactName: string;
  contactPhone: string;
  doorNo: string;
  street: string;
  area: string;
  city: string;
  state: string;
  postalCode: string;
  isDefault: boolean;
  distanceKm: number | null;
  serviceable: boolean;
};

type Slot = {
  id: string;
  slotName: string;
  available: boolean;
  maximumOrders: number;
  bookedOrders: number;
};

const POPULAR_BANKS = [
  { id: "HDFC", name: "HDFC Bank", code: "HDFC" },
  { id: "SBIN", name: "State Bank of India", code: "SBIN" },
  { id: "ICIC", name: "ICICI Bank", code: "ICIC" },
  { id: "UTIB", name: "Axis Bank", code: "UTIB" },
  { id: "KKBK", name: "Kotak Mahindra", code: "KKBK" },
  { id: "PUNB", name: "Punjab National Bank", code: "PUNB" },
];

const EMPTY_FORM = {
  contactName: "",
  contactPhone: "",
  doorNo: "",
  street: "",
  area: "",
  city: "Chennai",
  state: "Tamil Nadu",
  postalCode: "",
  addressType: "home" as "home" | "work" | "other",
  isDefault: true,
  latitude: undefined as number | undefined,
  longitude: undefined as number | undefined,
};

export default function CheckoutPage() {
  const router = useRouter();
  const { cart, cartLoading, user, userLoading, refreshCart, notify } = useApp();
  const { isStoreOpen } = useStoreStatus();

  const [addresses, setAddresses] = useState<Address[]>([]);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [addressId, setAddressId] = useState<string | null>(null);
  const [slotId, setSlotId] = useState<string | null>(null);
  const [rainSurgeExtra, setRainSurgeExtra] = useState(0);
  const [deliveryConfig, setDeliveryConfig] = useState<DeliveryChargeConfig>(DEFAULT_DELIVERY_CONFIG);

  const selectedAddress = useMemo(
    () => addresses.find((address) => address.id === addressId) ?? null,
    [addresses, addressId],
  );

  // Dedicated Payment State (Razorpay Gateway + COD)
  const [paymentMode, setPaymentMode] = useState<"razorpay" | "cod">("razorpay");
  const [razorpaySubMethod, setRazorpaySubMethod] = useState<"upi" | "card" | "netbanking">("upi");
  const [selectedUpiApp, setSelectedUpiApp] = useState<"gpay" | "phonepe" | "paytm" | "any">("gpay");
  const [selectedBank, setSelectedBank] = useState<string>("HDFC");

  const [notes, setNotes] = useState("");
  const [couponInput, setCouponInput] = useState("");
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponMessage, setCouponMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [idempotencyKey] = useState(() => `vf-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

  const { deliveryCharge, payableAmount, isFreeDelivery, amountToFreeDelivery } = useMemo(() => {
    return calculateDeliveryAndPayable({
      subtotal: cart.totals.subtotal,
      discount: cart.totals.discount,
      taxAmount: cart.totals.taxAmount,
      distanceKm: selectedAddress?.distanceKm ?? null,
      isFreeDeliveryCoupon: Boolean(
        cart.totals.couponCode && cart.totals.isFreeDelivery && !cart.totals.isAutoFreeDelivery,
      ),
      freeDeliveryThreshold: cart.totals.freeDeliveryThreshold ?? 0,
      extraFee: rainSurgeExtra,
      deliveryConfig,
    });
  }, [
    cart.totals.subtotal,
    cart.totals.discount,
    cart.totals.taxAmount,
    cart.totals.deliveryCharge,
    cart.totals.couponCode,
    cart.totals.isFreeDelivery,
    cart.totals.isAutoFreeDelivery,
    cart.totals.freeDeliveryThreshold,
    selectedAddress?.distanceKm,
    rainSurgeExtra,
    deliveryConfig,
  ]);

  async function handleApplyCoupon() {
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
    setCouponBusy(true);
    setCouponMessage(null);
    try {
      const res = await fetch("/api/v1/coupon", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const json = await res.json();
      if (!json.success) {
        setCouponMessage({ type: "err", text: json.error?.message || "Invalid coupon code" });
        return;
      }
      setCouponInput("");
      await refreshCart();
      setCouponMessage({ type: "ok", text: `Coupon ${code} applied!` });
      notify(`Coupon ${code} applied!`);
    } catch {
      setCouponMessage({ type: "err", text: "Network error applying coupon" });
    } finally {
      setCouponBusy(false);
    }
  }

  async function handleRemoveCoupon() {
    setCouponBusy(true);
    setCouponMessage(null);
    try {
      await fetch("/api/v1/coupon", { method: "DELETE" });
      await refreshCart();
      notify("Coupon removed");
    } finally {
      setCouponBusy(false);
    }
  }

  const loadContext = useCallback(async () => {
    try {
      const response = await fetch("/api/v1/checkout", { cache: "no-store" });
      const json = await response.json();
      if (!json.success) return;
      const list = (json.data?.addresses as Address[]) || [];
      setAddresses(list);
      setRainSurgeExtra(Number(json.data?.rainSurgeExtra ?? 0));
      if (json.data?.deliveryConfig) {
        setDeliveryConfig(json.data.deliveryConfig as DeliveryChargeConfig);
      }

      const availableSlots = (json.data?.slots as Slot[]) || [];
      setSlots(availableSlots);

      // Pre-fill user contact info in form
      if (json.data?.user) {
        setForm((prev) => ({
          ...prev,
          contactName: prev.contactName || json.data.user.name || "Customer",
          contactPhone: prev.contactPhone || json.data.user.phone || "9840532826",
        }));
      }

      // Address Selection / Show Form logic
      if (list.length > 0) {
        setAddressId((current) => current ?? list.find((a) => a.isDefault && a.serviceable)?.id ?? list[0]?.id ?? null);
        setShowForm(false);
      } else {
        setShowForm(true);
      }

      // Slot Selection logic
      if (availableSlots.length > 0) {
        setSlotId((current) => current ?? availableSlots.find((s) => s.available)?.id ?? availableSlots[0]?.id ?? null);
      }
    } catch (err) {
      console.warn("loadContext warning:", err);
    }
  }, []);

  useEffect(() => {
    if (!userLoading && !user) {
      router.replace("/login?redirect=/checkout");
    }
  }, [user, userLoading, router]);

  useEffect(() => {
    if (!user) return;
    const timer = setTimeout(() => void loadContext(), 0);
    return () => clearTimeout(timer);
  }, [user, loadContext]);

  const beganCheckoutRef = useRef(false);
  useEffect(() => {
    if (beganCheckoutRef.current || cartLoading || cart.items.length === 0) return;
    beganCheckoutRef.current = true;
    trackBeginCheckout({
      value: payableAmount || cart.totals.grandTotal,
      coupon: cart.totals.couponCode,
      items: cart.items.map((item) => ({
        item_id: item.productId,
        item_name: item.name,
        item_variant: item.variantName,
        price: Number(item.unitPrice),
        quantity: item.quantity,
      })),
    });
  }, [cartLoading, cart.items, cart.totals.grandTotal, cart.totals.couponCode, payableAmount]);


  // GPS Live Location Fetch
  async function handleUseLiveLocation() {
    if (typeof window === "undefined" || !navigator.geolocation) {
      notify("Geolocation is not supported by your browser");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const { latitude, longitude } = position.coords;
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}`,
          );
          const data = await res.json();
          const addr = data.address || {};
          const road = addr.road || addr.residential || addr.neighbourhood || "";
          const area = addr.suburb || addr.neighbourhood || addr.city_district || "KK Nagar";
          const pincode = addr.postcode ? addr.postcode.replace(/\D/g, "").slice(0, 6) : "600042";

          setForm((prev) => ({
            ...prev,
            street: road || prev.street || "Main Road",
            area: area || prev.area || "Chennai",
            city: "Chennai",
            state: "Tamil Nadu",
            postalCode: pincode.length === 6 ? pincode : "600042",
            latitude,
            longitude,
          }));
          notify("Location detected! Please enter Flat/Door number.");
        } catch {
          notify("Could not reverse lookup coordinates. Please enter manually.");
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocating(false);
        notify("Location access denied. Please enter pincode and address manually.");
      },
      { timeout: 10000, enableHighAccuracy: true },
    );
  }

  async function saveAddress(event?: React.FormEvent): Promise<string | null> {
    if (event) event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/v1/profile/addresses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await response.json();
      setBusy(false);
      if (!json.success) {
        setError(json.error?.message ?? "Could not save address");
        return null;
      }
      setShowForm(false);
      const newId = (json.data?.id as string) || `addr-${Date.now()}`;
      setAddressId(newId);
      await Promise.all([loadContext(), refreshCart()]);
      notify("Address saved successfully");
      return newId;
    } catch {
      setBusy(false);
      setError("Network error saving address");
      return null;
    }
  }

  function loadRazorpayScript(): Promise<boolean> {
    return new Promise((resolve) => {
      if (typeof window === "undefined") return resolve(false);
      if ((window as any).Razorpay) return resolve(true);
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  }

  async function placeOrder() {
    if (!isStoreOpen) {
      setError("Store is currently offline. Ordering is paused.");
      return;
    }
    let activeAddressId = addressId;

    // If no address selected but user filled form, auto-save first
    if (!activeAddressId) {
      if (form.doorNo && form.street && form.postalCode) {
        const savedId = await saveAddress();
        if (savedId) activeAddressId = savedId;
      } else if (addresses.length > 0) {
        activeAddressId = addresses[0].id;
        setAddressId(activeAddressId);
      } else {
        setShowForm(true);
        setError("Please enter your delivery address above to place order");
        return;
      }
    }

    const activeSlotId = slotId || slots[0]?.id || "slot-next-day-early";

    // Determine final payment method for backend
    let activeMethod: "cod" | "upi" | "card" | "netbanking" = "upi";
    if (paymentMode === "cod") {
      activeMethod = "cod";
    } else if (razorpaySubMethod === "card") {
      activeMethod = "card";
    } else if (razorpaySubMethod === "netbanking") {
      activeMethod = "netbanking";
    } else {
      activeMethod = "upi";
    }

    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/v1/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          addressId: activeAddressId || "addr-demo",
          deliverySlotId: activeSlotId,
          paymentMethod: activeMethod,
          notes: notes || undefined,
          idempotencyKey,
        }),
      });
      const json = await response.json();
      if (!json.success) {
        setBusy(false);
        setError(json.error?.message ?? "Could not place the order");
        return;
      }

      // Snapshot non-PII GA4 items before refreshCart clears the basket.
      const gaPurchaseItems = cart.items.map((item) => ({
        item_id: item.productId,
        item_name: item.name,
        item_variant: item.variantName,
        price: Number(item.unitPrice),
        quantity: item.quantity,
      }));
      const gaPurchaseValue = Number(json.data.grandTotal ?? payableAmount);
      const gaPurchaseShipping = Number(json.data.deliveryCharge ?? deliveryCharge);
      const gaPurchaseCoupon = cart.totals.couponCode;

      // COD Flow
      if (activeMethod === "cod") {
        trackPurchaseOnce({
          orderId: String(json.data.orderId),
          orderNumber: String(json.data.orderNumber || json.data.orderId),
          value: gaPurchaseValue,
          shipping: gaPurchaseShipping,
          coupon: gaPurchaseCoupon,
          items: gaPurchaseItems,
        });
        await refreshCart();
        notify(`Order ${json.data.orderNumber} placed successfully with Cash on Delivery!`);
        router.push(`/orders/${json.data.orderId}?placed=1`);
        return;
      }

      // Prepaid Razorpay Flow (UPI / Card / Netbanking)
      const payRes = await fetch("/api/v1/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: json.data.orderId }),
      });
      const payJson = await payRes.json();

      if (payJson?.success && payJson.data?.keyId) {
        const loaded = await loadRazorpayScript();
        if (!loaded) {
          setBusy(false);
          setError("Could not load Razorpay payment gateway. Please check your internet connection.");
          return;
        }

        const rawContact =
          selectedAddress?.contactPhone || form.contactPhone || user?.phone || "";
        const sanitizedPhone = rawContact.replace(/\D/g, "").slice(-10);

        const options = {
          key: payJson.data.keyId,
          amount: payJson.data.amount,
          currency: payJson.data.currency || "INR",
          name: "VeggieFlick Chennai",
          description: `Order #${json.data.orderNumber} - Fresh Veggies & Salads`,
          order_id: payJson.data.razorpayOrderId,
          prefill: {
            name: selectedAddress?.contactName || form.contactName || user?.fullName || "Customer",
            ...(sanitizedPhone.length === 10 ? { contact: sanitizedPhone } : {}),
            ...(user?.email ? { email: user.email } : {}),
            method: activeMethod,
          },
          config: {
            display: {
              blocks: {
                upi: {
                  name: "Pay via UPI (Google Pay, PhonePe, Paytm, BHIM)",
                  instruments: [{ method: "upi" }],
                },
                other: {
                  name: "Cards / Net Banking / Wallets",
                  instruments: [{ method: "card" }, { method: "netbanking" }, { method: "wallet" }],
                },
              },
              sequence: ["block.upi", "block.other"],
              preferences: {
                show_default_blocks: true,
              },
            },
          },
          notes: {
            orderId: json.data.orderId,
            hub: "K.K. Nagar Central Hub",
            selectedSubMethod: razorpaySubMethod,
            ...(razorpaySubMethod === "upi" ? { selectedUpiApp } : {}),
          },
          theme: {
            color: "#059669",
          },
          handler: async function (paymentResponse: any) {
            try {
              setBusy(true);
              const verifyRes = await fetch("/api/v1/payments", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  orderId: json.data.orderId,
                  razorpayOrderId: paymentResponse.razorpay_order_id,
                  razorpayPaymentId: paymentResponse.razorpay_payment_id,
                  razorpaySignature: paymentResponse.razorpay_signature,
                }),
              });
              const verifyJson = await verifyRes.json();
              if (verifyJson?.success) {
                trackPurchaseOnce({
                  orderId: String(json.data.orderId),
                  orderNumber: String(json.data.orderNumber || json.data.orderId),
                  value: gaPurchaseValue,
                  shipping: gaPurchaseShipping,
                  coupon: gaPurchaseCoupon,
                  items: gaPurchaseItems,
                });
                await refreshCart();
                notify(`Payment received (${paymentResponse.razorpay_payment_id})! Order confirmed.`);
                router.push(`/orders/${json.data.orderId}?placed=1`);
              } else {
                setBusy(false);
                setError(verifyJson?.error?.message || "Payment signature verification failed. Please contact support.");
              }
            } catch (err: any) {
              setBusy(false);
              setError("Payment verification error: " + (err?.message || "Please check order details."));
            }
          },
          modal: {
            ondismiss: function () {
              setBusy(false);
              notify("Payment window closed. Order created — you can complete payment from your orders page.");
              router.push(`/orders/${json.data.orderId}`);
            },
          },
        };

        const rzp = new (window as any).Razorpay(options);
        rzp.on("payment.failed", function (failResponse: any) {
          setBusy(false);
          setError((failResponse.error?.description || "Payment was not completed.") + " Please retry with Razorpay or choose Cash on Delivery.");
        });
        rzp.open();
        return;
      }

      // Gateway error vs unconfigured Razorpay keys
      if (!payJson?.success) {
        setBusy(false);
        const gatewayMsg =
          payJson?.error?.message ||
          "Could not initialize Razorpay checkout. You can retry payment from your Order page.";
        setError(gatewayMsg);
        notify(gatewayMsg, "error");
        router.push(`/orders/${json.data.orderId}?placed=1`);
        return;
      }

      // If Razorpay keys are not configured yet on server
      setBusy(false);
      await refreshCart();
      notify(`Order ${json.data.orderNumber} placed! Razorpay keys are not yet configured — complete payment from Orders once enabled.`, "error");
      router.push(`/orders/${json.data.orderId}?placed=1`);
    } catch (err: any) {
      setBusy(false);
      setError(err?.message ?? "Network error placing order. Please try again.");
    }
  }

  // Get dynamic button label based on payment method chosen
  function getCtaButtonText() {
    if (!isStoreOpen) return "Store Offline — Ordering Paused";
    if (busy) return "Processing Order…";
    if (paymentMode === "cod") return `Place Order (Cash on Delivery) • ${formatINR(payableAmount)}`;
    if (razorpaySubMethod === "upi") {
      if (selectedUpiApp === "gpay") return `Pay ${formatINR(payableAmount)} via Google Pay (Razorpay)`;
      if (selectedUpiApp === "phonepe") return `Pay ${formatINR(payableAmount)} via PhonePe (Razorpay)`;
      if (selectedUpiApp === "paytm") return `Pay ${formatINR(payableAmount)} via Paytm (Razorpay)`;
      return `Pay ${formatINR(payableAmount)} via UPI (Razorpay)`;
    }
    if (razorpaySubMethod === "card") {
      return `Pay ${formatINR(payableAmount)} via Card (Razorpay)`;
    }
    if (razorpaySubMethod === "netbanking") {
      return `Pay ${formatINR(payableAmount)} via Net Banking (Razorpay)`;
    }
    return `Pay ${formatINR(payableAmount)} with Razorpay`;
  }

  if (userLoading || (cartLoading && cart.items.length === 0)) {
    return (
      <div className="container-page py-20 text-center text-sm text-muted">
        <Loader2 className="h-6 w-6 animate-spin mx-auto mb-3 text-emerald-600" />
        Preparing checkout…
      </div>
    );
  }

  if (cart.items.length === 0) {
    return (
      <div className="container-page py-10">
        <EmptyState
          title="Nothing to check out"
          description="Your basket is empty. Add a few fresh vegetables and return to checkout."
          action={
            <Link href="/shop" className="btn btn-primary px-5 py-2.5 text-sm">
              Browse products
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="container-page py-6 md:py-10">
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Basket", href: "/cart" }, { label: "Checkout" }]} />
      <h1 className="mb-6 text-2xl font-black tracking-tight md:text-3xl text-slate-900">
        Order Checkout & Delivery
      </h1>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="grid gap-5">
          {/* Section 1: Delivery Address */}
          <section className="card p-5 border border-slate-200" aria-labelledby="address-heading">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 id="address-heading" className="flex items-center gap-2 text-lg font-bold text-slate-900">
                  <MapPin className="h-5 w-5 text-emerald-600" aria-hidden /> 1. Delivery Address / டெலிவரி முகவரி
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  Delivered from K.K. Nagar Central Hub across Chennai.
                </p>
              </div>
              {addresses.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowForm((open) => !open)}
                  className="text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-lg border border-emerald-200 hover:bg-emerald-100 transition-colors"
                >
                  {showForm ? "Cancel" : "+ Add New Address"}
                </button>
              )}
            </div>

            {/* Saved Addresses List */}
            {addresses.length > 0 && (
              <div className="grid gap-3 mb-4">
                {addresses.map((address) => (
                  <label
                    key={address.id}
                    className={`flex cursor-pointer gap-3 rounded-xl border p-3.5 transition-all ${
                      addressId === address.id ? "border-emerald-600 bg-emerald-50/50 shadow-xs" : "border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    <input
                      type="radio"
                      name="address"
                      className="mt-1 h-4 w-4 accent-emerald-600"
                      checked={addressId === address.id}
                      onChange={() => {
                        setAddressId(address.id);
                        setShowForm(false);
                      }}
                    />
                    <span className="flex-1 text-sm">
                      <span className="font-bold capitalize text-slate-900">
                        {address.addressType} · {address.contactName} ({address.contactPhone})
                      </span>
                      <span className="block text-slate-600 mt-0.5">
                        {address.doorNo}, {address.street}, {address.area}, {address.city} - {address.postalCode}
                      </span>
                      <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 bg-emerald-100/70 px-2 py-0.5 rounded">
                        <Check size={12} strokeWidth={2.5} /> Serviceable from KK Nagar Hub
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            )}

            {/* Address Input Form */}
            {showForm && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/20 p-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 mb-3 border-b border-emerald-200/60">
                  <span className="text-xs font-bold text-slate-800">
                    Enter New Delivery Address
                  </span>
                  <button
                    type="button"
                    onClick={handleUseLiveLocation}
                    disabled={locating}
                    className="inline-flex items-center gap-1.5 text-xs font-bold bg-white text-emerald-700 px-3 py-1.5 rounded-lg border border-emerald-300 shadow-xs hover:bg-emerald-50 transition-colors"
                  >
                    {locating ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
                    ) : (
                      <Navigation className="h-3.5 w-3.5 text-emerald-600" />
                    )}
                    <span>Use Live GPS Location</span>
                  </button>
                </div>

                <form onSubmit={saveAddress} className="grid gap-3 sm:grid-cols-2">
                  <label className="grid gap-1">
                    <span className="text-xs font-semibold text-slate-700">Full Name *</span>
                    <input
                      required
                      value={form.contactName}
                      onChange={(e) => setForm({ ...form, contactName: e.target.value })}
                      placeholder="Surjith Thangavel"
                      className="field bg-white"
                    />
                  </label>

                  <label className="grid gap-1">
                    <span className="text-xs font-semibold text-slate-700">Mobile Number *</span>
                    <input
                      required
                      value={form.contactPhone}
                      onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
                      placeholder="9840532826"
                      className="field bg-white"
                    />
                  </label>

                  <label className="grid gap-1">
                    <span className="text-xs font-semibold text-slate-700">Door / Flat No. *</span>
                    <input
                      required
                      value={form.doorNo}
                      onChange={(e) => setForm({ ...form, doorNo: e.target.value })}
                      placeholder="Flat 3B, Sunrise Apts"
                      className="field bg-white"
                    />
                  </label>

                  <label className="grid gap-1">
                    <span className="text-xs font-semibold text-slate-700">Street / Road *</span>
                    <input
                      required
                      value={form.street}
                      onChange={(e) => setForm({ ...form, street: e.target.value })}
                      placeholder="2nd Main Road"
                      className="field bg-white"
                    />
                  </label>

                  <label className="grid gap-1">
                    <span className="text-xs font-semibold text-slate-700">Area / Locality *</span>
                    <input
                      required
                      value={form.area}
                      onChange={(e) => setForm({ ...form, area: e.target.value })}
                      placeholder="Velachery / KK Nagar"
                      className="field bg-white"
                    />
                  </label>

                                    <label className="grid gap-1">
                    <span className="text-xs font-semibold text-slate-700">City / District *</span>
                    <input
                      required
                      value={form.city}
                      onChange={(e) => setForm({ ...form, city: e.target.value })}
                      placeholder="Chennai"
                      className="field bg-white"
                    />
                  </label>

                  <label className="grid gap-1">
                    <span className="text-xs font-semibold text-slate-700">State *</span>
                    <input
                      required
                      value={form.state}
                      onChange={(e) => setForm({ ...form, state: e.target.value })}
                      placeholder="Tamil Nadu"
                      className="field bg-white"
                    />
                  </label>

                  <label className="grid gap-1">
                    <span className="text-xs font-semibold text-slate-700">Pincode *</span>
                    <input
                      required
                      value={form.postalCode}
                      onChange={(e) => setForm({ ...form, postalCode: e.target.value.replace(/\D/g, "").slice(0, 6) })}
                      placeholder="600042"
                      className="field bg-white"
                    />
                  </label>

                  <label className="grid gap-1">
                    <span className="text-xs font-semibold text-slate-700">Address Type</span>
                    <select
                      value={form.addressType}
                      onChange={(e) => setForm({ ...form, addressType: e.target.value as any })}
                      className="field bg-white"
                    >
                      <option value="home">Home</option>
                      <option value="work">Work</option>
                      <option value="other">Other</option>
                    </select>
                  </label>

                  <div className="sm:col-span-2 pt-1 flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={busy}
                      className="btn btn-primary bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-5 py-2.5 shadow-sm"
                    >
                      {busy ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null} Save Address
                    </button>
                    {addresses.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowForm(false)}
                        className="btn btn-outline text-xs px-4 py-2.5"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </form>
              </div>
            )}
          </section>

          {/* Section 2: Delivery Slot (Next Day Morning) */}
          <section className="card p-5 border border-slate-200" aria-labelledby="slot-heading">
            <div className="mb-3">
              <h2 id="slot-heading" className="flex items-center gap-2 text-lg font-bold text-slate-900">
                <Truck className="h-5 w-5 text-emerald-600" aria-hidden /> 2. Delivery Slot / டெலிவரி நேரம் (Next Day)
              </h2>
              <div className="mt-2 flex items-center gap-2 rounded-lg bg-emerald-50 border border-emerald-200 p-2.5 text-xs text-emerald-950 font-medium">
                <Sparkles className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>
                  <strong>Fresh Morning Harvest:</strong> Vegetables are procured and cut fresh early morning. Orders placed today will be delivered in your selected slot tomorrow!
                </span>
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              {slots.map((slot) => {
                const isSelected = slotId === slot.id;
                return (
                  <label
                    key={slot.id}
                    className={`cursor-pointer rounded-xl border p-3.5 text-sm transition-all flex items-start gap-3 ${
                      isSelected ? "border-emerald-600 bg-emerald-50/60 shadow-xs" : "border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    <input
                      type="radio"
                      name="slot"
                      className="mt-1 h-4 w-4 accent-emerald-600"
                      checked={isSelected}
                      onChange={() => setSlotId(slot.id)}
                    />
                    <div className="flex-1">
                      <div className="font-bold text-slate-900 flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-emerald-700" />
                        <span>{slot.slotName}</span>
                      </div>
                      <span className="flex items-center gap-1 text-xs text-emerald-800 font-semibold mt-1">
                        <Check size={12} strokeWidth={2.5} /> Next Day Fresh Delivery
                      </span>
                    </div>
                  </label>
                );
              })}
            </div>
          </section>

          {/* Section 3: Dedicated Razorpay & COD Payment Architecture */}
          <section className="card p-5 border border-slate-200 shadow-sm" aria-labelledby="payment-heading">
            <div className="mb-4">
              <div className="flex items-center justify-between">
                <h2 id="payment-heading" className="flex items-center gap-2 text-lg font-bold text-slate-900">
                  <CreditCard className="h-5 w-5 text-emerald-600" aria-hidden /> 3. Payment Method / கட்டணம் செலுத்தும் முறை
                </h2>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  <span>256-Bit Encrypted</span>
                </div>
              </div>
              <p className="text-xs text-muted mt-0.5">
                Razorpay நேரடி ஆன்லைன் கட்டணம்: UPI (Google Pay, PhonePe, Paytm), Debit/Credit Cards & Net Banking.
              </p>
            </div>

            {/* Primary Payment Mode Selection (Razorpay Gateway & Cash on Delivery) */}
            <div className="grid gap-3 sm:grid-cols-2 mb-5">
              {/* Option 1: Razorpay Gateway */}
              <div
                onClick={() => { setPaymentMode("razorpay"); setError(null); }}
                className={`cursor-pointer rounded-2xl border-2 p-4 transition-all ${
                  paymentMode === "razorpay"
                    ? "border-emerald-600 bg-emerald-50/60 ring-2 ring-emerald-500/20 shadow-xs"
                    : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-sm text-slate-900 flex items-center gap-1.5">
                    <CreditCard className="h-4 w-4 text-emerald-700" />
                    <span>Razorpay</span>
                  </span>
                  <input
                    type="radio"
                    name="paymentMode"
                    className="h-4 w-4 accent-emerald-600"
                    checked={paymentMode === "razorpay"}
                    onChange={() => { setPaymentMode("razorpay"); setError(null); }}
                  />
                </div>
                <p className="text-[11px] text-slate-600 mt-1.5 leading-relaxed">
                  UPI (GPay, PhonePe, Paytm), Cards &amp; Net Banking via Razorpay.
                </p>
                <div className="mt-2.5 flex items-center gap-1">
                  <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                    Online Pay
                  </span>
                </div>
              </div>

              {/* Option 2: Cash on Delivery (COD) */}
              <div
                onClick={() => { setPaymentMode("cod"); setError(null); }}
                className={`cursor-pointer rounded-2xl border-2 p-4 transition-all ${
                  paymentMode === "cod"
                    ? "border-emerald-600 bg-emerald-50/60 ring-2 ring-emerald-500/20 shadow-xs"
                    : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-sm text-slate-900 flex items-center gap-1.5">
                    <Truck className="h-4 w-4 text-emerald-700" />
                    <span>Cash on Delivery</span>
                  </span>
                  <input
                    type="radio"
                    name="paymentMode"
                    className="h-4 w-4 accent-emerald-600"
                    checked={paymentMode === "cod"}
                    onChange={() => { setPaymentMode("cod"); setError(null); }}
                  />
                </div>
                <p className="text-[11px] text-slate-600 mt-1.5 leading-relaxed">
                  Pay cash at delivery doorstep. No advance payment required.
                </p>
                <div className="mt-2.5 flex items-center gap-1">
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                    Doorstep
                  </span>
                </div>
              </div>
            </div>

            {/* COD Content Panel */}
            {paymentMode === "cod" && (
              <div className="rounded-2xl border-2 border-slate-200 bg-slate-50 p-5 text-center mb-5 animate-in fade-in duration-200">
                <Truck className="h-8 w-8 text-emerald-700 mx-auto mb-2" />
                <h4 className="font-extrabold text-sm text-slate-900">Cash on Delivery Confirmed</h4>
                <p className="text-xs text-slate-600 mt-1 max-w-md mx-auto">
                  You can pay <strong>{formatINR(payableAmount, true)}</strong> using Cash to the delivery executive when your fresh produce arrives at your doorstep.
                </p>
              </div>
            )}

            {/* Sub-Methods Architecture when Razorpay is active */}
            {paymentMode === "razorpay" && (
              <div className="rounded-2xl border-2 border-emerald-500/30 bg-white p-4 shadow-sm animate-in fade-in duration-200">
                <div className="mb-3 flex items-center justify-between pb-2 border-b border-slate-100">
                  <span className="text-xs font-black uppercase tracking-wider text-slate-500">
                    Select Razorpay Payment Channel
                  </span>
                  <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                    Amount: {formatINR(payableAmount, true)}
                  </span>
                </div>

                {/* Sub-Tabs / Pills: UPI, Card, Net Banking */}
                <div className="grid grid-cols-3 gap-2 mb-4">
                  <button
                    type="button"
                    onClick={() => setRazorpaySubMethod("upi")}
                    className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl font-bold text-xs transition-all ${
                      razorpaySubMethod === "upi"
                        ? "bg-emerald-600 text-white shadow-md shadow-emerald-700/20"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    <Smartphone className="h-4 w-4" />
                    <span>UPI (GPay, PhonePe, Paytm)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRazorpaySubMethod("card")}
                    className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl font-bold text-xs transition-all ${
                      razorpaySubMethod === "card"
                        ? "bg-emerald-600 text-white shadow-md shadow-emerald-700/20"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    <CreditCard className="h-4 w-4" />
                    <span>Debit / Credit Card</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRazorpaySubMethod("netbanking")}
                    className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl font-bold text-xs transition-all ${
                      razorpaySubMethod === "netbanking"
                        ? "bg-emerald-600 text-white shadow-md shadow-emerald-700/20"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    <Building2 className="h-4 w-4" />
                    <span>Net Banking</span>
                  </button>
                </div>

                {/* TAB 1: UPI & Instant Apps (via Razorpay) */}
                {razorpaySubMethod === "upi" && (
                  <div className="space-y-4">
                    <p className="text-xs text-slate-600 font-medium">
                      Choose your preferred UPI app — clicking Pay opens Razorpay&apos;s verified UPI checkout:
                    </p>

                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {/* Google Pay */}
                      <div
                        onClick={() => setSelectedUpiApp("gpay")}
                        className={`cursor-pointer rounded-xl border-2 p-3.5 flex items-center justify-between transition-all ${
                          selectedUpiApp === "gpay"
                            ? "border-emerald-600 bg-emerald-50/50 shadow-sm"
                            : "border-slate-200 hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div className="p-1.5 rounded-lg bg-white shadow-xs border border-slate-200">
                            <GooglePayIcon className="h-7 w-7" />
                          </div>
                          <div>
                            <span className="font-extrabold text-sm text-slate-900 block">Google Pay (GPay)</span>
                            <span className="text-[11px] text-slate-500 block">Via Razorpay UPI</span>
                          </div>
                        </div>
                        {selectedUpiApp === "gpay" && (
                          <span className="h-5 w-5 rounded-full bg-emerald-600 text-white flex items-center justify-center">
                            <Check size={12} strokeWidth={3} />
                          </span>
                        )}
                      </div>

                      {/* PhonePe */}
                      <div
                        onClick={() => setSelectedUpiApp("phonepe")}
                        className={`cursor-pointer rounded-xl border-2 p-3.5 flex items-center justify-between transition-all ${
                          selectedUpiApp === "phonepe"
                            ? "border-emerald-600 bg-emerald-50/50 shadow-sm"
                            : "border-slate-200 hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div className="p-1 rounded-lg bg-white shadow-xs border border-slate-200">
                            <PhonePeIcon className="h-8 w-8" />
                          </div>
                          <div>
                            <span className="font-extrabold text-sm text-slate-900 block">PhonePe</span>
                            <span className="text-[11px] text-slate-500 block">Via Razorpay UPI</span>
                          </div>
                        </div>
                        {selectedUpiApp === "phonepe" && (
                          <span className="h-5 w-5 rounded-full bg-emerald-600 text-white flex items-center justify-center">
                            <Check size={12} strokeWidth={3} />
                          </span>
                        )}
                      </div>

                      {/* Paytm */}
                      <div
                        onClick={() => setSelectedUpiApp("paytm")}
                        className={`cursor-pointer rounded-xl border-2 p-3.5 flex items-center justify-between transition-all ${
                          selectedUpiApp === "paytm"
                            ? "border-emerald-600 bg-emerald-50/50 shadow-sm"
                            : "border-slate-200 hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div className="p-1 rounded-lg bg-white shadow-xs border border-slate-200">
                            <PaytmIcon className="h-6 w-14" />
                          </div>
                          <div>
                            <span className="font-extrabold text-sm text-slate-900 block">Paytm UPI</span>
                            <span className="text-[11px] text-slate-500 block">Via Razorpay UPI</span>
                          </div>
                        </div>
                        {selectedUpiApp === "paytm" && (
                          <span className="h-5 w-5 rounded-full bg-emerald-600 text-white flex items-center justify-center">
                            <Check size={12} strokeWidth={3} />
                          </span>
                        )}
                      </div>

                      {/* Other UPI / BHIM */}
                      <div
                        onClick={() => setSelectedUpiApp("any")}
                        className={`cursor-pointer rounded-xl border-2 p-3.5 flex items-center justify-between transition-all ${
                          selectedUpiApp === "any"
                            ? "border-emerald-600 bg-emerald-50/50 shadow-sm"
                            : "border-slate-200 hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div className="p-1 rounded-lg bg-white shadow-xs border border-slate-200">
                            <BhimUpiIcon className="h-6 w-14" />
                          </div>
                          <div>
                            <span className="font-extrabold text-sm text-slate-900 block">BHIM / Other UPI</span>
                            <span className="text-[11px] text-slate-500 block">Pay using any UPI ID</span>
                          </div>
                        </div>
                        {selectedUpiApp === "any" && (
                          <span className="h-5 w-5 rounded-full bg-emerald-600 text-white flex items-center justify-center">
                            <Check size={12} strokeWidth={3} />
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 2: Credit / Debit Card Info (Processed inside Razorpay) */}
                {razorpaySubMethod === "card" && (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <Lock className="h-5 w-5 text-emerald-700 shrink-0" />
                        <div>
                          <p className="text-xs font-extrabold text-slate-900">
                            Enter Card Securely in Razorpay Popup
                          </p>
                          <p className="text-[11px] text-slate-600 mt-0.5">
                            PCI-DSS Level 1 encrypted checkout with Visa, Mastercard & RuPay 3D-Secure OTP.
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <VisaIcon className="h-5 w-8" />
                        <MastercardIcon className="h-5 w-8" />
                        <RuPayIcon className="h-5 w-8" />
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 3: Net Banking */}
                {razorpaySubMethod === "netbanking" && (
                  <div className="space-y-3">
                    <p className="text-xs text-slate-600 font-medium">
                      Select your preferred bank (completed securely in Razorpay):
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {POPULAR_BANKS.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => setSelectedBank(b.id)}
                          className={`p-3 rounded-xl border text-left text-xs font-bold transition-all flex items-center justify-between ${
                            selectedBank === b.id
                              ? "border-emerald-600 bg-emerald-50 text-emerald-900 shadow-xs"
                              : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                          }`}
                        >
                          <span>{b.name}</span>
                          {selectedBank === b.id && <Check className="h-3.5 w-3.5 text-emerald-600" />}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Delivery Instructions */}
            <label className="mt-4 grid gap-1.5">
              <span className="text-xs font-bold text-slate-700">Delivery instructions (optional)</span>
              <textarea
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                rows={2}
                placeholder="E.g., Call on arrival, leave at door, chopped extra fine…"
                className="field"
              />
            </label>
          </section>
        </div>

        {/* Order Summary Sidebar */}
        <aside className="lg:sticky lg:top-28 lg:self-start">
          <div className="card p-5 border border-slate-200 shadow-md">
            <h2 className="text-lg font-black text-slate-900 border-b border-slate-100 pb-3">
              Order Summary
            </h2>
            <ul className="mt-3 grid max-h-56 gap-2.5 overflow-y-auto pr-1 text-sm">
              {cart.items.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
                  <span className="flex-1 truncate text-slate-700 font-medium">
                    {item.name}{item.variantName ? ` (${item.variantName})` : ""} × {item.quantity}
                  </span>
                  <span className="font-bold text-slate-900">{formatINR(item.totalPrice)}</span>
                </li>
              ))}
            </ul>

            {/* Promo Code Section */}
            <div className="mt-4 border-t border-slate-200 pt-4">
              <label htmlFor="checkout-promo" className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                Promo / Reward Code
              </label>
              {cart.totals.couponCode ? (
                <div className="flex items-center justify-between rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2">
                  <div>
                    <p className="font-mono text-xs font-black text-emerald-900">{cart.totals.couponCode}</p>
                    <p className="text-[11px] text-emerald-700 font-medium">
                      {cart.totals.discount > 0
                        ? `Saving ${formatINR(cart.totals.discount, true)}`
                        : "Free delivery applied"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRemoveCoupon()}
                    disabled={couponBusy}
                    className="text-xs font-bold text-rose-700 hover:underline disabled:opacity-50"
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <input
                    id="checkout-promo"
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void handleApplyCoupon();
                      }
                    }}
                    placeholder="FRESH50 / VF-WA-..."
                    className="flex-1 min-w-0 rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono font-bold uppercase focus:border-emerald-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleApplyCoupon()}
                    disabled={couponBusy || !couponInput.trim()}
                    className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {couponBusy ? "..." : "Apply"}
                  </button>
                </div>
              )}
              {couponMessage && (
                <p
                  className={`mt-1.5 text-[11px] font-semibold ${
                    couponMessage.type === "ok" ? "text-emerald-700" : "text-rose-700"
                  }`}
                >
                  {couponMessage.text}
                </p>
              )}
            </div>

            {cart.totals.freeDeliveryThreshold > 0 && (
              <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[11px] font-semibold text-emerald-900">
                {isFreeDelivery
                  ? "🎉 Free Delivery unlocked!"
                  : `Add ${formatINR(amountToFreeDelivery)} more for automatic FREE delivery (above ${formatINR(cart.totals.freeDeliveryThreshold)}).`}
              </div>
            )}

            {cart.totals.freeMiniProduct && (
              <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900">
                🎁 Complimentary Gift included: <strong>{cart.totals.freeMiniProduct.productName}</strong> (FREE)
              </div>
            )}

            <dl className="mt-4 grid gap-2 border-t border-slate-200 pt-4 text-sm">
              <div className="flex justify-between text-slate-600">
                <dt>Subtotal</dt>
                <dd className="font-semibold text-slate-900">{formatINR(cart.totals.subtotal, true)}</dd>
              </div>
              {cart.totals.discount > 0 && (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <dt>Coupon Discount{cart.totals.couponCode ? ` (${cart.totals.couponCode})` : ""}</dt>
                  <dd>−{formatINR(cart.totals.discount, true)}</dd>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <dt>Delivery Charge</dt>
                <dd className="font-semibold text-slate-900">
                  {deliveryCharge === 0 ? <span className="text-emerald-700 font-bold">FREE</span> : formatINR(deliveryCharge, true)}
                </dd>
              </div>
              <div className="mt-1 flex justify-between border-t border-slate-200 pt-3 text-lg font-black text-slate-900">
                <dt>Payable</dt>
                <dd className="text-emerald-700">{formatINR(payableAmount, true)}</dd>
              </div>
            </dl>

            {selectedAddress && (
              <p className="mt-3 rounded-lg bg-emerald-50 border border-emerald-200 p-2 text-xs text-emerald-950 font-medium">
                Delivering to {selectedAddress.area}, Chennai ({selectedAddress.postalCode}).
              </p>
            )}

            {error && (
              <div role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
                {error}
              </div>
            )}

            {/* Dynamic CTA Button */}
            <button
              type="button"
              onClick={() => void placeOrder()}
              disabled={busy || !isStoreOpen}
              className="btn btn-primary bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold mt-4 w-full py-3.5 text-sm sm:text-base shadow-lg shadow-emerald-900/30 transition-transform active:scale-98 flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {busy ? (
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
              ) : (
                <CheckCircle2 className="h-5 w-5" aria-hidden />
              )}
              <span>{getCtaButtonText()}</span>
            </button>
            <p className="mt-3 text-center text-[11px] text-slate-400">
              Orders confirmed instantly. WhatsApp alert sent to 98405 32826.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
