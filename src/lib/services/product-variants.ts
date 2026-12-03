import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { inventory, productImages, productVariants } from "@/db/schema";

export type PackKey = "100g" | "250g" | "500g" | "1kg";

export const STANDARD_PACK_SPECS: ReadonlyArray<{
  key: PackKey;
  variantName: string;
  weightKg: string;
  unit: string;
  defaultMrpFactor: number;
}> = [
  { key: "100g", variantName: "100 g", weightKg: "0.100", unit: "g", defaultMrpFactor: 1.25 },
  { key: "250g", variantName: "250 g", weightKg: "0.250", unit: "g", defaultMrpFactor: 1.25 },
  { key: "500g", variantName: "500 g", weightKg: "0.500", unit: "g", defaultMrpFactor: 1.2 },
  { key: "1kg", variantName: "1 kg", weightKg: "1.000", unit: "kg", defaultMrpFactor: 1.2 },
];

export type PackPriceInput = {
  price?: number | string;
  mrp?: number | string;
};

export type PackPricingPayload = Partial<Record<PackKey, PackPriceInput>>;

export function classifyPackKey(variantName?: string | null): PackKey | null {
  if (!variantName) return null;
  const lower = variantName.toLowerCase().trim();
  if (/(?:^|\b)100\s*g\b/.test(lower) || lower === "100g") return "100g";
  if (/(?:^|\b)250\s*g\b/.test(lower) || lower.includes("250")) return "250g";
  if (/(?:^|\b)500\s*g\b/.test(lower) || lower.includes("500")) return "500g";
  if (/(?:^|\b)1\s*kg\b/.test(lower) || lower.includes("1kg") || lower.includes("1 kg")) return "1kg";
  return null;
}

export function extractPackPricesFromBody(body: Record<string, unknown>): PackPricingPayload {
  const result: PackPricingPayload = {};
  const map: Array<[PackKey, string, string]> = [
    ["100g", "price100", "mrp100"],
    ["250g", "price250", "mrp250"],
    ["500g", "price500", "mrp500"],
    ["1kg", "price1kg", "mrp1kg"],
  ];

  for (const [key, priceField, mrpField] of map) {
    const rawPrice = body[priceField];
    const rawMrp = body[mrpField];
    if (rawPrice !== undefined && rawPrice !== null && rawPrice !== "" && Number(rawPrice) > 0) {
      result[key] = {
        price: Number(rawPrice),
        mrp: rawMrp !== undefined && rawMrp !== null && rawMrp !== "" ? Number(rawMrp) : undefined,
      };
    }
  }
  return result;
}

export async function upsertProductPackVariants(
  productId: string,
  packPrices: PackPricingPayload,
  stockQty?: number
) {
  const existingVariants = await db
    .select()
    .from(productVariants)
    .where(eq(productVariants.productId, productId))
    .orderBy(asc(productVariants.weight), asc(productVariants.sellingPrice));

  const stockToUse = stockQty !== undefined && Number.isFinite(Number(stockQty)) ? Math.max(0, Number(stockQty)) : 100;
  let hasDefault = existingVariants.some((v) => v.isDefault && v.status === "active");

  for (const spec of STANDARD_PACK_SPECS) {
    const input = packPrices[spec.key];
    if (!input || input.price === undefined) continue;

    const numPrice = Number(input.price);
    if (!Number.isFinite(numPrice) || numPrice <= 0) continue;

    const rawMrp = input.mrp !== undefined ? Number(input.mrp) : Math.round(numPrice * spec.defaultMrpFactor);
    const numMrp = Number.isFinite(rawMrp) && rawMrp >= numPrice ? rawMrp : numPrice;
    const discount = numMrp > numPrice ? Math.round(((numMrp - numPrice) / numMrp) * 100) : 0;

    const matching = existingVariants.find((v) => classifyPackKey(v.variantName) === spec.key);

    if (matching) {
      await db
        .update(productVariants)
        .set({
          variantName: spec.variantName,
          weight: spec.weightKg,
          unit: spec.unit,
          sellingPrice: String(numPrice),
          mrp: String(numMrp),
          discountPercentage: String(discount),
          status: "active",
          updatedAt: new Date(),
        })
        .where(eq(productVariants.id, matching.id));
    } else {
      const makeDefault = !hasDefault && spec.key === "100g";
      const [inserted] = await db
        .insert(productVariants)
        .values({
          productId,
          variantName: spec.variantName,
          weight: spec.weightKg,
          unit: spec.unit,
          mrp: String(numMrp),
          sellingPrice: String(numPrice),
          costPrice: String(Math.round(numPrice * 0.7)),
          discountPercentage: String(discount),
          isDefault: makeDefault,
          status: "active",
        })
        .returning({ id: productVariants.id });

      if (makeDefault) hasDefault = true;

      if (inserted?.id) {
        await db.insert(inventory).values({
          variantId: inserted.id,
          availableStock: stockToUse,
          reservedStock: 0,
          reorderLevel: 10,
        });
      }
    }
  }

  // Ensure one active variant is always marked isDefault so storefront queries stay deterministic
  const refreshed = await db
    .select()
    .from(productVariants)
    .where(and(eq(productVariants.productId, productId), eq(productVariants.status, "active")))
    .orderBy(asc(productVariants.weight), asc(productVariants.sellingPrice));

  if (refreshed.length > 0 && !refreshed.some((v) => v.isDefault)) {
    const preferred =
      refreshed.find((v) => classifyPackKey(v.variantName) === "100g") ||
      refreshed.find((v) => classifyPackKey(v.variantName) === "250g") ||
      refreshed.find((v) => classifyPackKey(v.variantName) === "500g") ||
      refreshed[0];
    await db
      .update(productVariants)
      .set({ isDefault: true, updatedAt: new Date() })
      .where(eq(productVariants.id, preferred.id));
  }
}

export async function upsertPrimaryProductImage(productId: string, imageUrl: string | null | undefined) {
  if (imageUrl === undefined) return;
  const cleanUrl = imageUrl?.trim() || "";

  const imgRows = await db
    .select()
    .from(productImages)
    .where(eq(productImages.productId, productId))
    .orderBy(asc(productImages.displayOrder));

  if (!cleanUrl) return;

  const primaryRow = imgRows.find((r) => r.isPrimary) ?? imgRows[0];
  if (primaryRow) {
    await db
      .update(productImages)
      .set({ imageUrl: cleanUrl, isPrimary: true })
      .where(eq(productImages.id, primaryRow.id));

    for (const extra of imgRows) {
      if (extra.id !== primaryRow.id && extra.isPrimary) {
        await db
          .update(productImages)
          .set({ isPrimary: false })
          .where(eq(productImages.id, extra.id));
      }
    }
  } else {
    await db.insert(productImages).values({
      productId,
      imageUrl: cleanUrl,
      isPrimary: true,
      displayOrder: 0,
    });
  }
}
