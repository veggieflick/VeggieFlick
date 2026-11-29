import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { handle, ok, parseBody } from "@/lib/api";

export const dynamic = "force-dynamic";

export type StorefrontFeedback = {
  id: string;
  name: string;
  location: string;
  rating: number;
  date: string;
  comment: string;
  verified: boolean;
  status: "Approved" | "Pending" | "Rejected";
  productTag?: string;
};

const DEFAULT_REVIEWS: StorefrontFeedback[] = [
  {
    id: "rev-1",
    name: "Lakshmi Sundaram",
    location: "51st Street, K K Nagar",
    rating: 5,
    date: "2 days ago",
    comment: "The precision-cut sambar mix and peeled small onions save me 25 minutes every single morning! Zero waste and extremely fresh.",
    verified: true,
    status: "Approved",
    productTag: "Sambar Cut Pack",
  },
  {
    id: "rev-2",
    name: "Dr. Rajesh Kumar",
    location: "Anna Nagar West",
    rating: 5,
    date: "3 days ago",
    comment: "Ordered the tossed fruit salad and sprouted salad bowl. Cold delivery through Uber Direct arrived crisp with zero browning.",
    verified: true,
    status: "Approved",
    productTag: "Fruit Salad Bowl",
  },
  {
    id: "rev-3",
    name: "Fathima Noor",
    location: "Ashok Nagar",
    rating: 5,
    date: "1 week ago",
    comment: "Subscribed to their weekly veggie box. Offers and promotion codes are sent directly to my phone. Excellent service!",
    verified: true,
    status: "Approved",
    productTag: "Weekly Subscription Box",
  },
  {
    id: "rev-4",
    name: "Venkatesh P.",
    location: "Adyar",
    rating: 4,
    date: "1 week ago",
    comment: "Timely delivery in the 6 AM - 8 AM morning slot. Per-order delivery fee is reasonable considering the ozone washing quality.",
    verified: true,
    status: "Approved",
    productTag: "Fresh Cut Veggies",
  },
];

async function loadReviews(): Promise<StorefrontFeedback[]> {
  try {
    const [row] = await db.select().from(appSettings).where(eq(appSettings.key, "storefront_reviews")).limit(1);
    if (row?.value) {
      const parsed = JSON.parse(row.value);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // fallback
  }
  return DEFAULT_REVIEWS;
}

export async function GET() {
  return handle(async () => {
    const all = await loadReviews();
    return ok(all.filter((r) => r.status === "Approved"));
  });
}

const createSchema = z.object({
  name: z.string().trim().min(2).max(100),
  location: z.string().trim().max(100).optional().default("Chennai Customer"),
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().min(3).max(1000),
});

export async function POST(request: Request) {
  return handle(async () => {
    const payload = await parseBody(request, createSchema);
    const existing = await loadReviews();
    const newItem: StorefrontFeedback = {
      id: `rev-${Date.now()}`,
      name: payload.name,
      location: payload.location || "Chennai Customer",
      rating: payload.rating,
      date: "Just now",
      comment: payload.comment,
      verified: true,
      status: "Approved",
      productTag: "Customer Review",
    };

    const nextList = [newItem, ...existing].slice(0, 50);
    await db
      .insert(appSettings)
      .values({ key: "storefront_reviews", value: JSON.stringify(nextList), updatedAt: new Date() })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value: JSON.stringify(nextList), updatedAt: new Date() },
      });

    return ok(newItem);
  });
}
