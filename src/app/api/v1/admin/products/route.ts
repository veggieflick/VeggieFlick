import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  categories,
  inventory,
  productImages,
  productVariants,
  products,
} from "@/db/schema";
import { ALL_PRODUCTS, getLiveProductsList } from "@/lib/data/all-products";
import { invalidateCatalogCache } from "@/lib/services/catalog-cache";
import { BACK_OFFICE_ROLES, getSession } from "@/lib/auth";
import {
  classifyPackKey,
  extractPackPricesFromBody,
  upsertPrimaryProductImage,
  upsertProductPackVariants,
} from "@/lib/services/product-variants";

export const dynamic = "force-dynamic";

function slugify(text: string) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

function estimatePackDefaults(basePrice: number, baseMrp: number, baseWeightKg: number) {
  const safeWeight = baseWeightKg > 0 ? baseWeightKg : 0.5;
  const pricePerKg = basePrice / safeWeight;
  const mrpPerKg = baseMrp / safeWeight;
  return {
    price100: Math.max(5, Math.round(pricePerKg * 0.12)),
    mrp100: Math.max(8, Math.round(mrpPerKg * 0.12)),
    price250: Math.max(10, Math.round(pricePerKg * 0.27)),
    mrp250: Math.max(15, Math.round(mrpPerKg * 0.27)),
    price500: Math.max(15, Math.round(pricePerKg * 0.52)),
    mrp500: Math.max(20, Math.round(mrpPerKg * 0.52)),
    price1kg: Math.max(25, Math.round(pricePerKg)),
    mrp1kg: Math.max(30, Math.round(mrpPerKg)),
  };
}

// GET /api/v1/admin/products - Authoritative PostgreSQL products & sorted pack variants
export async function GET() {
  try {
    const session = await getSession();
    if (!session || !BACK_OFFICE_ROLES.includes(session.role)) {
      return NextResponse.json({ error: "Unauthorized: Staff portal access required" }, { status: 403 });
    }

    const rawProducts = await db
      .select({
        id: products.id,
        name: products.name,
        tamilName: products.tamilName,
        slug: products.slug,
        sku: products.sku,
        emoji: products.emoji,
        shortDescription: products.shortDescription,
        status: products.status,
        isOrganic: products.isOrganic,
        isBestSeller: products.isBestSeller,
        isFeatured: products.isFeatured,
        isFreshToday: products.isFreshToday,
        isCutVegetable: products.isCutVegetable,
        customIngredients: products.customIngredients,
        categoryId: products.categoryId,
        categoryName: categories.name,
        categorySlug: categories.slug,
        createdAt: products.createdAt,
        variantId: productVariants.id,
        variantName: productVariants.variantName,
        variantWeight: productVariants.weight,
        variantIsDefault: productVariants.isDefault,
        unit: productVariants.unit,
        mrp: productVariants.mrp,
        price: productVariants.sellingPrice,
        availableStock: inventory.availableStock,
        imageUrl: productImages.imageUrl,
      })
      .from(products)
      .leftJoin(categories, eq(products.categoryId, categories.id))
      .leftJoin(
        productVariants,
        and(eq(productVariants.productId, products.id), eq(productVariants.status, "active"))
      )
      .leftJoin(inventory, eq(inventory.variantId, productVariants.id))
      .leftJoin(
        productImages,
        and(eq(productImages.productId, products.id), eq(productImages.isPrimary, true))
      )
      .where(eq(products.status, "active"))
      .orderBy(asc(categories.name), asc(products.name), asc(productVariants.weight));

    // Group variants & primary image per product deterministically
    const variantsByProd = new Map<
      string,
      Array<{
        variantId: string;
        variantName: string;
        weight: number;
        unit: string;
        price: number;
        mrp: number;
        isDefault: boolean;
        availableStock: number;
      }>
    >();

    const firstRowByProd = new Map<string, (typeof rawProducts)[number]>();

    for (const row of rawProducts) {
      if (!firstRowByProd.has(row.id)) {
        firstRowByProd.set(row.id, row);
      }
      if (row.variantId) {
        if (!variantsByProd.has(row.id)) variantsByProd.set(row.id, []);
        const list = variantsByProd.get(row.id)!;
        if (!list.some((v) => v.variantId === row.variantId)) {
          list.push({
            variantId: row.variantId,
            variantName: row.variantName || "500 g",
            weight: Number(row.variantWeight || 0.5),
            unit: row.unit || "g",
            price: Number(row.price || 0),
            mrp: Number(row.mrp || 0),
            isDefault: Boolean(row.variantIsDefault),
            availableStock: row.availableStock ?? 100,
          });
        }
      }
    }

    const resultList = [];
    for (const [id, p] of firstRowByProd.entries()) {
      const pVars = (variantsByProd.get(id) || []).sort((a, b) => a.weight - b.weight);
      const defaultVar = pVars.find((v) => v.isDefault) ?? pVars[0];

      const v100 = pVars.find((v) => classifyPackKey(v.variantName) === "100g");
      const v250 = pVars.find((v) => classifyPackKey(v.variantName) === "250g");
      const v500 = pVars.find((v) => classifyPackKey(v.variantName) === "500g");
      const v1kg = pVars.find((v) => classifyPackKey(v.variantName) === "1kg");

      const basePrice = defaultVar?.price || Number(p.price) || 35;
      const baseMrp = defaultVar?.mrp || Number(p.mrp) || Math.round(basePrice * 1.25);
      const baseWeight = defaultVar?.weight || 0.5;
      const est = estimatePackDefaults(basePrice, baseMrp, baseWeight);

      resultList.push({
        id: p.id,
        name: p.name,
        tamilName: p.tamilName || "",
        slug: p.slug,
        sku: p.sku || `VF-${p.id.slice(0, 6).toUpperCase()}`,
        emoji: p.emoji || "",
        shortDescription: p.shortDescription || "",
        status: p.status || "active",
        isOrganic: !!p.isOrganic,
        isBestSeller: !!p.isBestSeller,
        isFeatured: !!p.isFeatured,
        isFreshToday: !!p.isFreshToday,
        isCutVegetable: !!p.isCutVegetable,
        customIngredients: p.customIngredients || [],
        variants: pVars,
        price100: v100 ? v100.price : est.price100,
        mrp100: v100 ? v100.mrp : est.mrp100,
        price250: v250 ? v250.price : est.price250,
        mrp250: v250 ? v250.mrp : est.mrp250,
        price500: v500 ? v500.price : est.price500,
        mrp500: v500 ? v500.mrp : est.mrp500,
        price1kg: v1kg ? v1kg.price : est.price1kg,
        mrp1kg: v1kg ? v1kg.mrp : est.mrp1kg,
        hasSaved100: Boolean(v100),
        hasSaved250: Boolean(v250),
        hasSaved500: Boolean(v500),
        hasSaved1kg: Boolean(v1kg),
        categoryId: p.categoryId,
        categoryName: p.categoryName || "Chopped Vegetables",
        variantId: defaultVar?.variantId || p.variantId,
        variantName: defaultVar?.variantName || p.variantName || "500 g",
        unit: defaultVar?.unit || p.unit || "g",
        mrp: baseMrp,
        price: basePrice,
        availableStock: defaultVar?.availableStock ?? p.availableStock ?? 100,
        imageUrl: p.imageUrl || null,
      });
    }

    // Fallback only when DB has 0 rows
    if (resultList.length === 0) {
      const source = getLiveProductsList().length > 0 ? getLiveProductsList() : ALL_PRODUCTS;
      source.forEach((p, idx) => {
        const est = estimatePackDefaults(Number(p.price || 35), Number(p.mrp || 45), 0.5);
        resultList.push({
          id: p.id,
          name: p.name,
          tamilName: p.tamilName || "",
          slug: p.slug,
          sku: `VF-${String(idx + 1001).padStart(4, "0")}`,
          emoji: p.emoji || "",
          shortDescription: p.shortDescription || "",
          status: "active",
          isOrganic: p.isOrganic,
          isBestSeller: p.isBestSeller,
          isFeatured: p.isFeatured,
          isFreshToday: p.isFreshToday,
          isCutVegetable: p.isCutVegetable,
          customIngredients: p.customIngredients || [],
          variants: [],
          ...est,
          hasSaved100: false,
          hasSaved250: false,
          hasSaved500: false,
          hasSaved1kg: false,
          categoryId: null,
          categoryName: p.categoryName || "Chopped Vegetable",
          variantId: p.variantId || `var-${p.id}`,
          variantName: p.variantName || "250 g",
          unit: p.unit || "g",
          mrp: Number(p.mrp || 40),
          price: Number(p.price || 30),
          availableStock: p.availableStock ?? 100,
          imageUrl: p.imageUrl || null,
        });
      });
    }

    return NextResponse.json(
      { success: true, products: resultList },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" } }
    );
  } catch (error) {
    console.error("Failed to fetch admin products:", error);
    return NextResponse.json(
      { error: (error as Error).message || "Failed to load products" },
      { status: 500 }
    );
  }
}

// POST /api/v1/admin/products - Create a new product in PostgreSQL DB with pack variants
export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session || !BACK_OFFICE_ROLES.includes(session.role)) {
      return NextResponse.json({ error: "Unauthorized: Staff portal access required" }, { status: 403 });
    }

    const body = (await request.json()) as Record<string, any>;
    const {
      name,
      tamilName,
      emoji,
      categoryName,
      price,
      mrp,
      variantName,
      unit,
      stock,
      imageUrl,
      shortDescription,
      isOrganic,
      isBestSeller,
      isFeatured,
      isFreshToday,
      isCutVegetable,
      customIngredients,
    } = body;

    if (!name || price === undefined) {
      return NextResponse.json({ error: "Product name and price are required" }, { status: 400 });
    }

    const slug = `${slugify(String(name))}-${Date.now().toString().slice(-4)}`;
    const generatedSku = `VF-${Math.floor(100000 + Math.random() * 900000)}`;

    let categoryId: string | null = null;
    const foundCategory = await db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.name, String(categoryName || "Chopped Vegetables (Instant/Ready to cook)")))
      .limit(1);

    if (foundCategory.length > 0) {
      categoryId = foundCategory[0].id;
    } else {
      const allCat = await db.select({ id: categories.id }).from(categories).limit(1);
      if (allCat.length > 0) categoryId = allCat[0].id;
    }

    if (!categoryId) {
      return NextResponse.json({ error: "No active category found in database" }, { status: 400 });
    }

    const [newProduct] = await db
      .insert(products)
      .values({
        name: String(name).trim(),
        tamilName: tamilName ? String(tamilName) : null,
        slug,
        sku: generatedSku,
        emoji: String(emoji || ""),
        categoryId,
        shortDescription: shortDescription ? String(shortDescription) : null,
        isOrganic: !!isOrganic,
        isBestSeller: !!isBestSeller,
        isFeatured: !!isFeatured,
        isFreshToday: !!isFreshToday,
        isCutVegetable: !!isCutVegetable,
        customIngredients: Array.isArray(customIngredients) ? customIngredients : null,
        status: "active",
      })
      .returning();

    const numPrice = Number(price);
    const numMrp = Number(mrp || price);
    const discount = numMrp > numPrice ? Math.round(((numMrp - numPrice) / numMrp) * 100) : 0;

    const [newVariant] = await db
      .insert(productVariants)
      .values({
        productId: newProduct.id,
        variantName: variantName || "100 g",
        weight: "0.100",
        unit: unit || "g",
        mrp: String(numMrp),
        sellingPrice: String(numPrice),
        costPrice: String(Math.round(numPrice * 0.7)),
        discountPercentage: String(discount),
        isDefault: true,
        status: "active",
      })
      .returning();

    await db.insert(inventory).values({
      variantId: newVariant.id,
      availableStock: Number(stock ?? 100),
      reservedStock: 0,
      reorderLevel: 10,
    });

    const packPrices = extractPackPricesFromBody(body);
    if (Object.keys(packPrices).length > 0) {
      await upsertProductPackVariants(newProduct.id, packPrices, Number(stock ?? 100));
    }

    if (imageUrl) {
      await upsertPrimaryProductImage(newProduct.id, String(imageUrl));
    }

    await invalidateCatalogCache();
    revalidatePath("/", "layout");
    revalidatePath("/");
    revalidatePath("/offers");
    revalidatePath("/shop");
    revalidatePath("/admin");
    revalidatePath("/admin/catalog");

    return NextResponse.json({
      success: true,
      product: {
        id: newProduct.id,
        name: newProduct.name,
        tamilName: newProduct.tamilName || "",
        slug: newProduct.slug,
        emoji: newProduct.emoji || "",
        shortDescription: newProduct.shortDescription || "",
        status: "active",
        isOrganic: !!isOrganic,
        isBestSeller: !!isBestSeller,
        isFeatured: !!isFeatured,
        isFreshToday: !!isFreshToday,
        isCutVegetable: !!isCutVegetable,
        categoryName: categoryName || "Chopped Vegetables (Instant/Ready to cook)",
        variantId: newVariant.id,
        variantName: newVariant.variantName,
        unit: newVariant.unit,
        mrp: numMrp,
        price: numPrice,
        sku: generatedSku,
        availableStock: Number(stock ?? 100),
        imageUrl: imageUrl || null,
      },
    });
  } catch (error) {
    console.error("Failed to create product:", error);
    return NextResponse.json(
      { error: (error as Error).message || "Failed to create product" },
      { status: 500 }
    );
  }
}
