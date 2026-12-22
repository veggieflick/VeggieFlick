/**
 * Syncs VeggieFlick's updated 21.12.2026 catalog (src/lib/data/all-products.ts)
 * into PostgreSQL/Supabase cleanly using DATABASE_URL from .env (no hardcoded secrets).
 *
 * Usage (after `npm.cmd install`):
 *   node scripts/sync-rate-sheet-2026-12-21.js
 */
require("dotenv").config();
const fs = require("node:fs");
const path = require("node:path");
const { Pool } = require("pg");

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("ERROR: DATABASE_URL is not set in .env");
  process.exit(1);
}

const allProductsPath = path.resolve(__dirname, "../src/lib/data/all-products.ts");
const src = fs.readFileSync(allProductsPath, "utf8");
const match = src.match(/export const ALL_PRODUCTS[^=]*=\s*(\[[\s\S]*?\n\]);/);
if (!match) {
  console.error("ERROR: Could not parse ALL_PRODUCTS from src/lib/data/all-products.ts");
  process.exit(1);
}
const products = JSON.parse(match[1]);

async function main() {
  const isLocal = /localhost|127\.0\.0\.1/.test(DATABASE_URL);
  const pool = new Pool({
    connectionString: DATABASE_URL,
    ssl: isLocal ? false : { rejectUnauthorized: false },
  });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // Load category slug -> id map
    const catRes = await client.query("SELECT id, slug FROM categories");
    const catBySlug = new Map(catRes.rows.map((r) => [r.slug, r.id]));

    let inserted = 0;
    let updated = 0;
    let variantsUpserted = 0;

    for (const p of products) {
      const categoryId = catBySlug.get(p.categorySlug);
      if (!categoryId) {
        console.warn(`SKIP (category missing in DB): ${p.slug} -> ${p.categorySlug}`);
        continue;
      }

      const existing = await client.query(
        "SELECT id FROM products WHERE slug = $1 LIMIT 1",
        [p.slug]
      );

      let productId;
      if (existing.rows.length > 0) {
        productId = existing.rows[0].id;
        await client.query(
          `UPDATE products
             SET name = $1,
                 tamil_name = $2,
                 short_description = $3,
                 category_id = $4,
                 is_cut_vegetable = $5,
                 is_best_seller = $6,
                 is_featured = $7,
                 is_fresh_today = $8,
                 status = 'active',
                 updated_at = NOW()
           WHERE id = $9`,
          [
            p.name,
            p.tamilName || null,
            p.shortDescription || null,
            categoryId,
            Boolean(p.isCutVegetable),
            Boolean(p.isBestSeller),
            Boolean(p.isFeatured),
            Boolean(p.isFreshToday),
            productId,
          ]
        );
        updated++;
      } else {
        const sku = `VF-${String(p.slug).replace(/[^a-z0-9]/gi, "").slice(0, 6).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
        const ins = await client.query(
          `INSERT INTO products (
             id, name, tamil_name, slug, sku, emoji, category_id,
             short_description, is_organic, is_best_seller, is_featured,
             is_fresh_today, is_cut_vegetable, status
           ) VALUES (
             $1, $2, $3, $4, $5, $6, $7,
             $8, $9, $10, $11,
             $12, $13, 'active'
           ) RETURNING id`,
          [
            p.id,
            p.name,
            p.tamilName || null,
            p.slug,
            sku,
            p.emoji || "",
            categoryId,
            p.shortDescription || null,
            Boolean(p.isOrganic),
            Boolean(p.isBestSeller),
            Boolean(p.isFeatured),
            Boolean(p.isFreshToday),
            Boolean(p.isCutVegetable),
          ]
        );
        productId = ins.rows[0].id;
        inserted++;
      }

      // Sync primary image
      if (p.imageUrl) {
        const imgRes = await client.query(
          "SELECT id FROM product_images WHERE product_id = $1 AND is_primary = true LIMIT 1",
          [productId]
        );
        if (imgRes.rows.length > 0) {
          await client.query(
            "UPDATE product_images SET image_url = $1, thumbnail_url = $1 WHERE id = $2",
            [p.imageUrl, imgRes.rows[0].id]
          );
        } else {
          await client.query(
            `INSERT INTO product_images (product_id, image_url, thumbnail_url, is_primary, display_order)
             VALUES ($1, $2, $2, true, 0)`,
            [productId, p.imageUrl]
          );
        }
      }

      // Deactivate old variants not in current list, upsert current ones
      const activeNames = (p.variants || []).map((v) => v.variantName);
      if (activeNames.length > 0) {
        await client.query(
          `UPDATE product_variants
              SET status = 'inactive', is_default = false, updated_at = NOW()
            WHERE product_id = $1 AND NOT (variant_name = ANY($2::text[]))`,
          [productId, activeNames]
        );
      }

      for (const v of p.variants || []) {
        const vRes = await client.query(
          `SELECT id FROM product_variants
            WHERE id = $1 OR (product_id = $2 AND variant_name = $3)
            ORDER BY CASE WHEN id = $1 THEN 0 ELSE 1 END
            LIMIT 1`,
          [v.id, productId, v.variantName]
        );

        let variantId;
        if (vRes.rows.length > 0) {
          variantId = vRes.rows[0].id;
          await client.query(
            `UPDATE product_variants
                SET variant_name = $1,
                    weight = $2,
                    unit = $3,
                    mrp = $4,
                    selling_price = $5,
                    discount_percentage = $6,
                    is_default = $7,
                    status = 'active',
                    updated_at = NOW()
              WHERE id = $8`,
            [
              v.variantName,
              String(v.weight ?? 0.1),
              v.unit || "g",
              String(v.mrp),
              String(v.sellingPrice),
              String(v.discountPercentage ?? 0),
              Boolean(v.isDefault),
              variantId,
            ]
          );
        } else {
          const insVar = await client.query(
            `INSERT INTO product_variants (
               id, product_id, variant_name, weight, unit, mrp, selling_price,
               cost_price, discount_percentage, is_default, status
             ) VALUES (
               $1, $2, $3, $4, $5, $6, $7,
               $8, $9, $10, 'active'
             ) RETURNING id`,
            [
              v.id,
              productId,
              v.variantName,
              String(v.weight ?? 0.1),
              v.unit || "g",
              String(v.mrp),
              String(v.sellingPrice),
              String(Math.round(Number(v.sellingPrice) * 0.7)),
              String(v.discountPercentage ?? 0),
              Boolean(v.isDefault),
            ]
          );
          variantId = insVar.rows[0].id;
        }

        const invRes = await client.query(
          "SELECT id FROM inventory WHERE variant_id = $1 LIMIT 1",
          [variantId]
        );
        if (invRes.rows.length === 0) {
          await client.query(
            `INSERT INTO inventory (variant_id, available_stock, reserved_stock, reorder_level)
             VALUES ($1, $2, 0, 10)`,
            [variantId, Number(v.availableStock ?? 100)]
          );
        } else {
          await client.query(
            "UPDATE inventory SET available_stock = $1, updated_at = NOW() WHERE id = $2",
            [Number(v.availableStock ?? 100), invRes.rows[0].id]
          );
        }
        variantsUpserted++;
      }
    }

    await client.query("COMMIT");
    console.log(
      `DONE! Updated: ${updated}, Inserted: ${inserted}, Variants synced: ${variantsUpserted}`
    );
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Sync failed (rolled back):", err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

main();
