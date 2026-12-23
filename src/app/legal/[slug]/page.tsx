import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Breadcrumb } from "@/components/ui/primitives";

export const dynamic = "force-static";

type Params = Promise<{ slug: string }>;

const DOCUMENTS: Record<string, { title: string; updated: string; sections: { heading: string; body: string }[] }> = {
  privacy: {
    title: "Privacy Policy",
    updated: "23 December 2026",
    sections: [
      {
        heading: "Information we collect",
        body: "We collect your name, mobile number, email, delivery addresses and order history to fulfil orders. Payment details are handled entirely by Razorpay — VeggieFlick never stores card numbers, UPI handles or CVV data on its servers.",
      },
      {
        heading: "How we use your data",
        body: "Your data is used to deliver orders, process refunds, send transactional updates over SMS, email and WhatsApp, prevent fraud and improve our service. We do not sell personal data to third parties.",
      },
      {
        heading: "Consent and communication preferences",
        body: "Transactional messages relating to your orders are always sent. Marketing messages require explicit consent and can be turned off at any time from your account or by replying STOP to any message.",
      },
      {
        heading: "Data retention and security",
        body: "Order records are retained as required for accounting and audit purposes. Access is role-restricted, all traffic is encrypted in transit, and every back-office action is written to an audit log.",
      },
      {
        heading: "Contact & your rights",
        body: "You can request a copy of your data, correct inaccuracies or ask for deletion of non-statutory records by writing to veggieflick@gmail.com or calling +91 98405 32826. Business address: No.1128, New No.51, 75th Street, 12th Sector, K.K. Nagar, Chennai - 600078. FSSAI Registration No.: 22426545000536. We respond within 30 days.",
      },
    ],
  },
  terms: {
    title: "Terms & Conditions",
    updated: "23 December 2026",
    sections: [
      {
        heading: "Business identity",
        body: "This website (https://www.veggieflick.com) is operated by VeggieFlick, No.1128, New No.51, 75th Street, 12th Sector, K.K. Nagar, Chennai - 600078. FSSAI Registration No.: 22426545000536. Contact: +91 98405 32826 · veggieflick@gmail.com.",
      },
      {
        heading: "Service area & delivery timings",
        body: "VeggieFlick delivers within a 25 km radius of K.K. Nagar, Chennai. Orders placed before 9:00 PM on the previous day are delivered during the next-day morning slot from 6:00 AM to 8:00 AM.",
      },
      {
        heading: "Pricing and availability",
        body: "Prices of fresh produce fluctuate daily. The price shown at the moment your order is confirmed is final; all totals are recalculated on our servers before payment. Items may be substituted only with your consent.",
      },
      {
        heading: "Weights and tolerances",
        body: "Fresh produce is subject to a natural weight tolerance of ±5% after cleaning and trimming. Cut vegetables are packed by net weight after processing.",
      },
      {
        heading: "Cancellation and refunds",
        body: "Orders may be cancelled for a full refund before the 9:00 PM previous-day order cut-off. Quality complaints require a photo sent within 2 hours of delivery. Approved refunds are processed back to the original payment method within 5 to 7 working days. See /legal/refund for full details.",
      },
      {
        heading: "Liability",
        body: "Our liability for any order is limited to the value of that order. VeggieFlick is not liable for indirect losses arising from delivery delays caused by weather, civic disruptions or force majeure events.",
      },
    ],
  },
  refund: {
    title: "Refund & Cancellation Policy",
    updated: "23 December 2026",
    sections: [
      {
        heading: "Order cancellation before cut-off",
        body: "Because our fresh vegetables are washed, peeled and cut specifically for each morning's orders, cancellations are accepted before the 9:00 PM previous-day order cut-off. Eligible cancellations receive a full refund.",
      },
      {
        heading: "After cut-off (9:00 PM previous day)",
        body: "Once the 9:00 PM cut-off has passed and preparation has begun, orders cannot be cancelled.",
      },
      {
        heading: "Quality complaints",
        body: "If you receive damaged, spoiled or incorrect produce, please send a clear photo of the item(s) along with your order number to WhatsApp (+91 98405 32826) or email (veggieflick@gmail.com) within 2 hours of delivery.",
      },
      {
        heading: "Refund method & timeline",
        body: "All approved refunds are issued to the original payment method within 5 to 7 working days. For Cash on Delivery orders, our team will coordinate refund settlement directly with you.",
      },
      {
        heading: "Support contact",
        body: "VeggieFlick · No.1128, New No.51, 75th Street, 12th Sector, K.K. Nagar, Chennai - 600078 · Phone/WhatsApp: +91 98405 32826 · Email: veggieflick@gmail.com · FSSAI Registration No.: 22426545000536.",
      },
    ],
  },
  delivery: {
    title: "Delivery Policy",
    updated: "23 December 2026",
    sections: [
      {
        heading: "Service area",
        body: "VeggieFlick delivers freshly cut vegetables within a 25 km radius of our K.K. Nagar hub (No.1128, New No.51, 75th Street, 12th Sector, K.K. Nagar, Chennai - 600078).",
      },
      {
        heading: "Order cut-off & morning delivery slot",
        body: "Order cut-off time is 9:00 PM on the previous day. All confirmed orders are delivered fresh the next morning in our 6:00 AM to 8:00 AM delivery slot.",
      },
      {
        heading: "Delivery charges",
        body: "Per-order delivery charges (based on distance or flat hub charge as configured) are clearly displayed in your basket and checkout before payment. There are no hidden fees.",
      },
      {
        heading: "Receiving your order",
        body: "Please ensure someone is available at the delivery address during the 6:00 AM to 8:00 AM window. If you encounter any quality issue on receipt, please share a clear photo within 2 hours of delivery via WhatsApp (+91 98405 32826) or email (veggieflick@gmail.com).",
      },
      {
        heading: "Delays & force majeure",
        body: "While we strive to deliver every order between 6:00 AM and 8:00 AM, rare delays caused by heavy rain, traffic disruptions or civic events will be communicated promptly via WhatsApp or phone.",
      },
    ],
  },
};

export function generateStaticParams() {
  return Object.keys(DOCUMENTS).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const doc = DOCUMENTS[slug];
  if (!doc) return { title: "Document not found" };
  return {
    title: doc.title,
    description: `${doc.title} for VeggieFlick — freshly cut vegetable delivery in Chennai (25 km radius from K.K. Nagar).`,
    alternates: { canonical: `/legal/${slug}` },
  };
}

export default async function LegalPage({ params }: { params: Params }) {
  const { slug } = await params;
  const doc = DOCUMENTS[slug];
  if (!doc) notFound();

  return (
    <div className="container-page py-6 md:py-10">
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: doc.title }]} />
      <div className="mx-auto max-w-3xl">
        <h1 className="text-3xl font-extrabold tracking-tight md:text-4xl">{doc.title}</h1>
        <p className="mt-2 text-sm text-muted">Last updated {doc.updated}</p>
        <div className="mt-8 grid gap-7">
          {doc.sections.map((section) => (
            <section key={section.heading}>
              <h2 className="text-lg font-bold">{section.heading}</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-700">{section.body}</p>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
