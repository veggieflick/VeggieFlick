import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  categories,
  inventory,
  productImages,
  productVariants,
  products,
} from "@/db/schema";
import { toNumber } from "@/lib/utils";

export const dynamic = "force-dynamic";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function cleanText(value: string | null | undefined, fallback: string): string {
  const stripped = (value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return stripped || fallback;
}

/**
 * Live Google Merchant Center RSS 2.0 XML Product Feed.
 * URL: https://www.veggieflick.com/api/feed/google-merchant.xml
 * Uses only real active products, prices (INR), stock, and image URLs from PostgreSQL.
 */
export async function GET() {
  const rawSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const siteUrl = (rawSiteUrl && rawSiteUrl.length > 0 && !rawSiteUrl.includes("localhost")
    ? rawSiteUrl
    : "https://www.veggieflick.com"
  ).replace(/\/$/, "");

  const rows = await db
    .select({
      id: products.id,
      sku: products.sku,
      name: products.name,
      slug: products.slug,
      shortDescription: products.shortDescription,
      description: products.description,
      categoryName: categories.name,
      variantId: productVariants.id,
      variantName: productVariants.variantName,
      sellingPrice: productVariants.sellingPrice,
      mrp: productVariants.mrp,
      availableStock: inventory.availableStock,
      imageUrl: productImages.imageUrl,
    })
    .from(products)
    .innerJoin(categories, eq(categories.id, products.categoryId))
    .innerJoin(
      productVariants,
      and(
        eq(productVariants.productId, products.id),
        eq(productVariants.status, "active"),
        eq(productVariants.isDefault, true),
      ),
    )
    .leftJoin(inventory, eq(inventory.variantId, productVariants.id))
    .leftJoin(
      productImages,
      and(eq(productImages.productId, products.id), eq(productImages.isPrimary, true)),
    )
    .where(eq(products.status, "active"))
    .orderBy(asc(categories.sortOrder), asc(products.name));

  // Deduplicate by product id in case multiple primary images exist.
  const seen = new Set<string>();
  const itemsXml: string[] = [];

  for (const row of rows) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);

    const price = toNumber(row.sellingPrice, 0);
    if (price <= 0) continue;

    // Merchant Center requires a valid http(s) image URL (skip data: URIs or missing images).
    const rawImg = row.imageUrl?.trim() ?? "";
    if (!rawImg || rawImg.startsWith("data:")) continue;
    const imageLink = rawImg.startsWith("http")
      ? rawImg
      : `${siteUrl}${rawImg.startsWith("/") ? rawImg : `/${rawImg}`}`;

    const itemId = row.sku || row.variantId;
    const title = `${row.name} (${row.variantName})`.slice(0, 150);
    const description = cleanText(
      row.shortDescription || row.description,
      `${row.name} (${row.variantName}) freshly prepared by VeggieFlick in Chennai.`,
    ).slice(0, 5000);
    const productLink = `${siteUrl}/product/${row.slug}`;
    const availability = (row.availableStock ?? 0) > 0 ? "in_stock" : "out_of_stock";

    itemsXml.push(
      [
        "    <item>",
        `      <g:id>${escapeXml(itemId)}</g:id>`,
        `      <g:title>${escapeXml(title)}</g:title>`,
        `      <g:description>${escapeXml(description)}</g:description>`,
        `      <g:link>${escapeXml(productLink)}</g:link>`,
        `      <g:image_link>${escapeXml(imageLink)}</g:image_link>`,
        `      <g:availability>${availability}</g:availability>`,
        `      <g:price>${price.toFixed(2)} INR</g:price>`,
        "      <g:brand>VeggieFlick</g:brand>",
        "      <g:condition>new</g:condition>",
        "      <g:identifier_exists>false</g:identifier_exists>",
        `      <g:product_type>${escapeXml(row.categoryName)}</g:product_type>`,
        "      <g:google_product_category>Food, Beverages &amp; Tobacco &gt; Food Items &gt; Fruits &amp; Vegetables</g:google_product_category>",
        "    </item>",
      ].join("\n"),
    );
  }

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
    "  <channel>",
    "    <title>VeggieFlick Product Feed</title>",
    `    <link>${escapeXml(siteUrl)}</link>`,
    "    <description>Freshly cut vegetables, fruits, sprouts, and combo packs delivered across Chennai (25 km radius from K.K. Nagar).</description>",
    itemsXml.join("\n"),
    "  </channel>",
    "</rss>",
  ].join("\n");

  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=600",
    },
  });
}
