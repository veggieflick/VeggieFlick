import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { and, asc, eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import {
  categories,
  inventory,
  productImages,
  productVariants,
  products,
} from "@/db/schema";
import { ALL_PRODUCTS, updateLiveProduct } from "@/lib/data/all-products";
import { invalidateCatalogCache } from "@/lib/services/catalog-cache";
import { BACK_OFFICE_ROLES, getSession } from "@/lib/auth";
import {
  classifyPackKey,
  extractPackPricesFromBody,
  upsertPrimaryProductImage,
  upsertProductPackVariants,
} from "@/lib/services/product-variants";

function slugify(text: string) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

function isUUID(str: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
}

// PUT /api/v1/admin/products/[id] - Update product, image, stock, and per-weight prices durably in PostgreSQL
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session || !BACK_OFFICE_ROLES.includes(session.role)) {
      return NextResponse.json({ error: "Unauthorized: Staff portal access required" }, { status: 403 });
    }

    const { id: productId } = await params;
    const body = (await request.json()) as Record<string, unknown>;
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
      status,
      customIngredients,
    } = body as Record<string, any>;

    if (!productId) {
      return NextResponse.json({ error: "Product ID missing" }, { status: 400 });
    }

    const packPrices = extractPackPricesFromBody(body);

    // 1. Resolve category ID
    let categoryId: string | undefined;
    if (categoryName) {
      const foundCategory = await db
        .select({ id: categories.id })
        .from(categories)
        .where(eq(categories.name, String(categoryName)))
        .limit(1);

      if (foundCategory.length > 0) {
        categoryId = foundCategory[0].id;
      } else {
        const looseCategory = await db
          .select({ id: categories.id })
          .from(categories)
          .where(ilike(categories.name, `%${String(categoryName).split(" ")[0]}%`))
          .limit(1);
        if (looseCategory.length > 0) {
          categoryId = looseCategory[0].id;
        } else {
          const firstCat = await db.select({ id: categories.id }).from(categories).limit(1);
          if (firstCat.length > 0) categoryId = firstCat[0].id;
        }
      }
    }

    // 2. Locate target product UUID in PostgreSQL
    let targetDbId: string | null = null;
    const targetSlug = slugify(String(name || productId.replace(/^prod-/, "")));

    if (isUUID(productId)) {
      const [foundById] = await db
        .select({ id: products.id })
        .from(products)
        .where(eq(products.id, productId))
        .limit(1);
      if (foundById) targetDbId = foundById.id;
    }

    if (!targetDbId) {
      const staticItem = ALL_PRODUCTS.find(
        (p) =>
          p.id === productId ||
          p.slug === productId ||
          (name && p.name.toLowerCase().trim() === String(name).toLowerCase().trim())
      );

      if (staticItem) {
        const conditions = [];
        if (isUUID(staticItem.id)) conditions.push(eq(products.id, staticItem.id));
        if (staticItem.slug) conditions.push(eq(products.slug, staticItem.slug));
        if (staticItem.name) conditions.push(ilike(products.name, staticItem.name));

        if (conditions.length > 0) {
          const [foundByStatic] = await db
            .select({ id: products.id })
            .from(products)
            .where(or(...conditions))
            .limit(1);
          if (foundByStatic) targetDbId = foundByStatic.id;
        }
      }
    }

    if (!targetDbId) {
      const [foundBySlug] = await db
        .select({ id: products.id })
        .from(products)
        .where(
          or(
            eq(products.slug, productId),
            eq(products.slug, targetSlug),
            name ? ilike(products.name, `%${String(name)}%`) : undefined
          )
        )
        .limit(1);
      if (foundBySlug) targetDbId = foundBySlug.id;
    }

    // 3. Auto-create in PostgreSQL if missing from DB
    if (!targetDbId) {
      const newId = isUUID(productId) ? productId : crypto.randomUUID();
      const [fallbackCat] = categoryId
        ? [{ id: categoryId }]
        : await db.select({ id: categories.id }).from(categories).limit(1);

      if (!fallbackCat?.id) {
        return NextResponse.json({ error: "No active category found in database" }, { status: 400 });
      }

      const finalSlug = targetSlug || slugify(productId);
      const [insertedProduct] = await db
        .insert(products)
        .values({
          id: newId,
          categoryId: fallbackCat.id,
          name: String(name || productId),
          slug: finalSlug,
          sku: `VF-${finalSlug.slice(0, 10).toUpperCase().replace(/-/g, "")}`,
          tamilName: tamilName ? String(tamilName) : null,
          emoji: String(emoji || ""),
          shortDescription: shortDescription ? String(shortDescription) : null,
          isOrganic: !!isOrganic,
          isBestSeller: !!isBestSeller,
          isFeatured: !!isFeatured,
          isFreshToday: !!isFreshToday,
          isCutVegetable: !!isCutVegetable,
          status: status || "active",
          customIngredients: Array.isArray(customIngredients) ? customIngredients : null,
        })
        .returning({ id: products.id });

      targetDbId = insertedProduct.id;

      const numPrice = Number(price || packPrices["250g"]?.price || packPrices["500g"]?.price || 35);
      const numMrp = Number(mrp || packPrices["250g"]?.mrp || Math.round(numPrice * 1.25));
      const discount = numMrp > numPrice ? Math.round(((numMrp - numPrice) / numMrp) * 100) : 0;

      const [insertedVariant] = await db
        .insert(productVariants)
        .values({
          productId: targetDbId,
          variantName: variantName || "500 g",
          weight: "0.500",
          unit: unit || "g",
          mrp: String(numMrp),
          sellingPrice: String(numPrice),
          costPrice: String(Math.round(numPrice * 0.7)),
          discountPercentage: String(discount),
          isDefault: true,
          status: "active",
        })
        .returning({ id: productVariants.id });

      if (insertedVariant?.id) {
        await db.insert(inventory).values({
          variantId: insertedVariant.id,
          availableStock: stock !== undefined ? Number(stock) : 100,
        });
      }
    }

    // 4. Update core product row in PostgreSQL
    const [existingProductRow] = await db.select({ name: products.name, slug: products.slug }).from(products).where(eq(products.id, targetDbId)).limit(1);
    const updateFields: Record<string, any> = { updatedAt: new Date() };
    if (name !== undefined) {
      updateFields.name = String(name);
      if (!existingProductRow || existingProductRow.name.trim() !== String(name).trim()) updateFields.slug = slugify(String(name));
    }
    if (tamilName !== undefined) updateFields.tamilName = tamilName;
    if (emoji !== undefined) updateFields.emoji = emoji;
    if (categoryId !== undefined) updateFields.categoryId = categoryId;
    if (shortDescription !== undefined) updateFields.shortDescription = shortDescription;
    if (isOrganic !== undefined) updateFields.isOrganic = !!isOrganic;
    if (isBestSeller !== undefined) updateFields.isBestSeller = !!isBestSeller;
    if (isFeatured !== undefined) updateFields.isFeatured = !!isFeatured;
    if (isFreshToday !== undefined) updateFields.isFreshToday = !!isFreshToday;
    if (isCutVegetable !== undefined) updateFields.isCutVegetable = !!isCutVegetable;
    if (status !== undefined) updateFields.status = status;
    if (Array.isArray(customIngredients)) updateFields.customIngredients = customIngredients;

    await db.update(products).set(updateFields).where(eq(products.id, targetDbId));

    // 5. Upsert independent per-weight pack variants (100g, 250g, 500g, 1kg) FIRST
    if (Object.keys(packPrices).length > 0) {
      await upsertProductPackVariants(
        targetDbId,
        packPrices,
        stock !== undefined ? Number(stock) : undefined
      );
    }

    // 6. Update base/default variant when top-level price/mrp changed and NOT already set via packPrices
    const activeVariants = await db
      .select()
      .from(productVariants)
      .where(and(eq(productVariants.productId, targetDbId), eq(productVariants.status, "active")))
      .orderBy(asc(productVariants.weight), asc(productVariants.sellingPrice));

    const defaultVar = activeVariants.find((v) => v.isDefault) ?? activeVariants[0];
    const defaultPackKey = defaultVar ? classifyPackKey(defaultVar.variantName) : null;
    const defaultSetByPack = Boolean(defaultPackKey && packPrices[defaultPackKey]?.price !== undefined);

    if (defaultVar && (price !== undefined || mrp !== undefined) && !defaultSetByPack) {
      const numPrice = price !== undefined ? Number(price) : Number(defaultVar.sellingPrice);
      const numMrp = mrp !== undefined ? Number(mrp) : Math.max(numPrice, Number(defaultVar.mrp));
      const discount = numMrp > numPrice ? Math.round(((numMrp - numPrice) / numMrp) * 100) : 0;

      await db
        .update(productVariants)
        .set({
          sellingPrice: String(numPrice),
          mrp: String(numMrp),
          discountPercentage: String(discount),
          ...(unit !== undefined ? { unit: String(unit) } : {}),
          updatedAt: new Date(),
        })
        .where(eq(productVariants.id, defaultVar.id));
    }

    // 7. Update stock across active variants
    if (stock !== undefined) {
      const allVars = await db
        .select({ id: productVariants.id })
        .from(productVariants)
        .where(eq(productVariants.productId, targetDbId));

      for (const v of allVars) {
        const [existingInv] = await db
          .select({ id: inventory.id })
          .from(inventory)
          .where(eq(inventory.variantId, v.id))
          .limit(1);

        if (existingInv) {
          await db
            .update(inventory)
            .set({ availableStock: Number(stock), updatedAt: new Date() })
            .where(eq(inventory.id, existingInv.id));
        } else {
          await db.insert(inventory).values({
            variantId: v.id,
            availableStock: Number(stock),
          });
        }
      }
    }

    // 8. Persist primary product image durably in product_images
    if (imageUrl !== undefined) {
      await upsertPrimaryProductImage(targetDbId, imageUrl);
    }

    // Keep fallback memory map aligned for dev fallback
    updateLiveProduct(productId, {
      name,
      tamilName,
      emoji,
      categoryName,
      price: price !== undefined ? Number(price) : undefined,
      mrp: mrp !== undefined ? Number(mrp) : undefined,
      availableStock: stock !== undefined ? Number(stock) : undefined,
      imageUrl,
      shortDescription,
      isOrganic: isOrganic !== undefined ? !!isOrganic : undefined,
      isBestSeller: isBestSeller !== undefined ? !!isBestSeller : undefined,
      isFeatured: isFeatured !== undefined ? !!isFeatured : undefined,
      isFreshToday: isFreshToday !== undefined ? !!isFreshToday : undefined,
      isCutVegetable: isCutVegetable !== undefined ? !!isCutVegetable : undefined,
    });

    // Purge Next.js route caches so storefront reflects changes immediately
    await invalidateCatalogCache();
    revalidatePath("/", "layout");
    revalidatePath("/");
    revalidatePath("/offers");
    revalidatePath("/product/[slug]", "page");
    revalidatePath("/shop");
    revalidatePath("/admin");
    revalidatePath("/admin/catalog");
    const effectiveSlug = String(updateFields.slug || existingProductRow?.slug || targetSlug);
    if (effectiveSlug) revalidatePath(`/product/${effectiveSlug}`);

    return NextResponse.json({
      success: true,
      id: targetDbId,
      message: "Product, image & pack prices saved permanently in PostgreSQL!",
    });
  } catch (error) {
    console.error("Failed to update product:", error);
    return NextResponse.json(
      { error: (error as Error).message || "Failed to update product in database" },
      { status: 500 }
    );
  }
}

// DELETE /api/v1/admin/products/[id] - Delete product from PostgreSQL DB
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session || !BACK_OFFICE_ROLES.includes(session.role)) {
      return NextResponse.json({ error: "Unauthorized: Staff portal access required" }, { status: 403 });
    }
    const { id: productId } = await params;
    if (!productId) {
      return NextResponse.json({ error: "Product ID missing" }, { status: 400 });
    }

    let targetDbId: string | null = null;
    if (isUUID(productId)) {
      targetDbId = productId;
    } else {
      const [found] = await db
        .select({ id: products.id })
        .from(products)
        .where(or(eq(products.slug, productId), eq(products.slug, slugify(productId))))
        .limit(1);
      if (found) targetDbId = found.id;
    }

    if (targetDbId) {
      await db.delete(products).where(eq(products.id, targetDbId));
    }

    await invalidateCatalogCache();
    revalidatePath("/", "layout");
    revalidatePath("/");
    revalidatePath("/offers");
    revalidatePath("/product/[slug]", "page");
    revalidatePath("/shop");
    revalidatePath("/admin");
    revalidatePath("/admin/catalog");

    return NextResponse.json({
      success: true,
      message: "Product deleted permanently from database!",
    });
  } catch (error) {
    console.error("Failed to delete product:", error);
    return NextResponse.json(
      { error: (error as Error).message || "Failed to delete product" },
      { status: 500 }
    );
  }
}
