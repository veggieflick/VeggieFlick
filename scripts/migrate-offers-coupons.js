/**
 * Safe, idempotent, additive migration for VeggieFlick Offers & Coupons module.
 * Uses DATABASE_URL from .env (zero hardcoded secrets).
 * Preserves all existing tables, products, customers, orders, and coupons.
 *
 * Usage:
 *   node scripts/migrate-offers-coupons.js
 */
require("dotenv").config();
const { Pool } = require("pg");

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("ERROR: DATABASE_URL is not set in .env");
  process.exit(1);
}

const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const OFFER_SEEDS = [
  {
    key: "first_order",
    title: "First Order Offer — ₹50 OFF",
    subtitle: "For new VeggieFlick customers only",
    description: "Get flat ₹50 OFF on your very first order above ₹299. Use code FRESH50 at checkout.",
    couponCode: "FRESH50",
    discountType: "fixed_amount",
    discountValue: "50.00",
    minOrderAmount: "299.00",
    maxDiscount: "50.00",
    usageLimit: 10000,
    perUserLimit: 1,
    expiryDays: 365,
    isActive: true,
    isAutoApply: false,
    isProductCredit: false,
    sortOrder: 1,
    configJson: { firstOrderOnly: true },
  },
  {
    key: "instagram_reward",
    title: "Instagram Reward — ₹500 Product Credit",
    subtitle: "Post a photo or Reel tagging @veggieflick",
    description:
      "Complete an eligible order, share a photo or Reel tagging @veggieflick, and submit your post URL. After admin approval, receive a unique ₹500 VeggieFlick product credit code (not cash).",
    couponCode: null,
    discountType: "fixed_amount",
    discountValue: "500.00",
    minOrderAmount: "0.00",
    maxDiscount: "500.00",
    usageLimit: 1,
    perUserLimit: 1,
    expiryDays: 30,
    isActive: true,
    isAutoApply: false,
    isProductCredit: true,
    sortOrder: 2,
    configJson: { rewardWorth: 500, instagramHandle: "@veggieflick", dailyCodeEnabled: true, dailyCodePrefix: "VF-IG" },
  },
  {
    key: "whatsapp_reward",
    title: "WhatsApp Status Reward — ₹100 OFF",
    subtitle: "Share our official poster on WhatsApp Status",
    description:
      "Share the official VeggieFlick poster on your WhatsApp Status and upload a screenshot. Once verified by our team, receive a unique single-use ₹100 OFF coupon for your next order.",
    couponCode: null,
    discountType: "fixed_amount",
    discountValue: "100.00",
    minOrderAmount: "299.00",
    maxDiscount: "100.00",
    usageLimit: 1,
    perUserLimit: 1,
    expiryDays: 30,
    isActive: true,
    isAutoApply: false,
    isProductCredit: false,
    sortOrder: 3,
    configJson: {
      dailyCodeEnabled: true,
      dailyCodePrefix: "VF-WA",
      whatsappPosterText:
        "Freshly cut vegetables, fruits & sprouts delivered at 6 AM across Chennai! Order before 9 PM at https://www.veggieflick.com",
    },
  },
  {
    key: "free_delivery",
    title: "Free Delivery Above ₹599",
    subtitle: "Applied automatically at checkout",
    description: "Enjoy FREE morning delivery on all eligible orders of ₹599 or more — no coupon code needed.",
    couponCode: null,
    discountType: "free_delivery",
    discountValue: "0.00",
    minOrderAmount: "599.00",
    maxDiscount: null,
    usageLimit: 100000,
    perUserLimit: 1000,
    expiryDays: 365,
    isActive: true,
    isAutoApply: true,
    isProductCredit: false,
    sortOrder: 4,
    configJson: { freeDeliveryThreshold: 599 },
  },
  {
    key: "second_order",
    title: "Second Order Welcome Back — ₹30 OFF",
    subtitle: "Exclusive for returning 2nd-order customers",
    description: "Placed your first order? Get ₹30 OFF your second order using code COMEBACK30.",
    couponCode: "COMEBACK30",
    discountType: "fixed_amount",
    discountValue: "30.00",
    minOrderAmount: "199.00",
    maxDiscount: "30.00",
    usageLimit: 10000,
    perUserLimit: 1,
    expiryDays: 365,
    isActive: true,
    isAutoApply: false,
    isProductCredit: false,
    sortOrder: 5,
    configJson: { secondOrderOnly: true },
  },
  {
    key: "combo",
    title: "Combo Kit Special — ₹40 OFF",
    subtitle: "Buy any 2 selected combo kits",
    description: "Save ₹40 instantly when you add 2 or more selected VeggieFlick combo kits to your basket. Code: COMBO40.",
    couponCode: "COMBO40",
    discountType: "fixed_amount",
    discountValue: "40.00",
    minOrderAmount: "0.00",
    maxDiscount: "40.00",
    usageLimit: 10000,
    perUserLimit: 5,
    expiryDays: 365,
    isActive: true,
    isAutoApply: false,
    isProductCredit: false,
    sortOrder: 6,
    configJson: { requiredComboQty: 2, eligibleComboIds: [] },
  },
  {
    key: "referral",
    title: "Refer a Friend — ₹50 Reward",
    subtitle: "Share your unique referral code",
    description:
      "Share your VeggieFlick referral code with friends in Chennai. Earn a unique ₹50 reward coupon after their first successful order.",
    couponCode: null,
    discountType: "fixed_amount",
    discountValue: "50.00",
    minOrderAmount: "199.00",
    maxDiscount: "50.00",
    usageLimit: 10000,
    perUserLimit: 1,
    expiryDays: 60,
    isActive: true,
    isAutoApply: false,
    isProductCredit: false,
    sortOrder: 7,
    configJson: { referralMinOrder: 199 },
  },
  {
    key: "free_mini_product",
    title: "Free Mini Product",
    subtitle: "Complimentary surprise on eligible orders",
    description: "Receive an admin-selected complimentary mini product automatically with qualifying orders.",
    couponCode: null,
    discountType: "fixed_amount",
    discountValue: "0.00",
    minOrderAmount: "399.00",
    maxDiscount: null,
    usageLimit: 10000,
    perUserLimit: 100,
    expiryDays: 365,
    isActive: false,
    isAutoApply: true,
    isProductCredit: false,
    sortOrder: 8,
    configJson: { freeProductId: null, freeVariantId: null, freeProductName: null },
  },
];

async function main() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // 1. Create enums idempotently
    await client.query(`
      DO $$ BEGIN
        CREATE TYPE reward_claim_type_enum AS ENUM ('instagram', 'whatsapp');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `);
    await client.query(`
      DO $$ BEGIN
        CREATE TYPE reward_claim_status_enum AS ENUM (
          'pending', 'approved', 'rejected', 'coupon_generated', 'coupon_sent', 'redeemed', 'expired'
        );
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `);

    // 2. Create promotional_offers table
    await client.query(`
      CREATE TABLE IF NOT EXISTS promotional_offers (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        key varchar(64) NOT NULL,
        title varchar(160) NOT NULL,
        subtitle varchar(240),
        description text,
        coupon_code varchar(40),
        discount_type discount_type_enum NOT NULL DEFAULT 'fixed_amount',
        discount_value numeric(12,2) NOT NULL DEFAULT 0,
        min_order_amount numeric(12,2) NOT NULL DEFAULT 0,
        max_discount numeric(12,2),
        usage_limit integer NOT NULL DEFAULT 10000,
        per_user_limit integer NOT NULL DEFAULT 1,
        expiry_days integer NOT NULL DEFAULT 30,
        starts_at timestamptz,
        expires_at timestamptz,
        is_active boolean NOT NULL DEFAULT true,
        is_auto_apply boolean NOT NULL DEFAULT false,
        is_product_credit boolean NOT NULL DEFAULT false,
        sort_order integer NOT NULL DEFAULT 0,
        config_json jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz
      );
      CREATE UNIQUE INDEX IF NOT EXISTS promotional_offers_key_idx ON promotional_offers (key);
      CREATE INDEX IF NOT EXISTS promotional_offers_sort_idx ON promotional_offers (sort_order);
    `);

    // 3. Extend coupons table additively
    await client.query(`
      ALTER TABLE coupons
        ADD COLUMN IF NOT EXISTS campaign_key varchar(64),
        ADD COLUMN IF NOT EXISTS offer_id uuid REFERENCES promotional_offers(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS assigned_profile_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS assigned_phone varchar(20),
        ADD COLUMN IF NOT EXISTS per_user_limit integer NOT NULL DEFAULT 1,
        ADD COLUMN IF NOT EXISTS is_product_credit boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS sent_at timestamptz,
        ADD COLUMN IF NOT EXISTS sent_channel varchar(32),
        ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS rules_json jsonb;
      CREATE INDEX IF NOT EXISTS coupons_campaign_idx ON coupons (campaign_key);
      CREATE INDEX IF NOT EXISTS coupons_assigned_profile_idx ON coupons (assigned_profile_id);
    `);

    // 4. Create reward_claims table
    await client.query(`
      CREATE TABLE IF NOT EXISTS reward_claims (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        claim_type reward_claim_type_enum NOT NULL,
        customer_name varchar(160) NOT NULL,
        customer_phone varchar(20) NOT NULL,
        order_number varchar(40) NOT NULL,
        instagram_post_url text,
        screenshot_url text,
        status reward_claim_status_enum NOT NULL DEFAULT 'pending',
        rejection_reason text,
        generated_coupon_id uuid REFERENCES coupons(id) ON DELETE SET NULL,
        reviewed_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
        reviewed_at timestamptz,
        sent_at timestamptz,
        admin_notes text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz
      );
      CREATE UNIQUE INDEX IF NOT EXISTS reward_claims_order_type_idx ON reward_claims (order_id, claim_type);
      CREATE INDEX IF NOT EXISTS reward_claims_type_status_idx ON reward_claims (claim_type, status);
      CREATE INDEX IF NOT EXISTS reward_claims_profile_idx ON reward_claims (profile_id);
    `);

    // 5. Create coupon_redemptions table
    await client.query(`
      CREATE TABLE IF NOT EXISTS coupon_redemptions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        coupon_id uuid NOT NULL REFERENCES coupons(id) ON DELETE CASCADE,
        offer_id uuid REFERENCES promotional_offers(id) ON DELETE SET NULL,
        profile_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
        order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        coupon_code varchar(40) NOT NULL,
        campaign_key varchar(64),
        discount_amount numeric(12,2) NOT NULL DEFAULT 0,
        order_subtotal numeric(12,2) NOT NULL DEFAULT 0,
        order_total numeric(12,2) NOT NULL DEFAULT 0,
        redeemed_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS coupon_redemptions_coupon_order_idx ON coupon_redemptions (coupon_id, order_id);
      CREATE INDEX IF NOT EXISTS coupon_redemptions_coupon_idx ON coupon_redemptions (coupon_id);
      CREATE INDEX IF NOT EXISTS coupon_redemptions_profile_idx ON coupon_redemptions (profile_id);
      CREATE INDEX IF NOT EXISTS coupon_redemptions_campaign_idx ON coupon_redemptions (campaign_key);
    `);

    // 6. Extend referrals table additively
    await client.query(`
      ALTER TABLE referrals
        ADD COLUMN IF NOT EXISTS referred_order_id uuid REFERENCES orders(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS reward_amount numeric(12,2) NOT NULL DEFAULT 50.00,
        ADD COLUMN IF NOT EXISTS reward_coupon_id uuid REFERENCES coupons(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS fraud_flag text,
        ADD COLUMN IF NOT EXISTS completed_at timestamptz;
      CREATE INDEX IF NOT EXISTS referrals_referrer_idx ON referrals (referrer_id);
      CREATE INDEX IF NOT EXISTS referrals_referred_idx ON referrals (referred_id);
      CREATE INDEX IF NOT EXISTS referrals_code_idx ON referrals (referral_code);
    `);

    // 7. Fetch active combo product IDs for default Combo Offer selection
    const comboRes = await client.query(`
      SELECT p.id, p.name FROM products p
      JOIN categories c ON c.id = p.category_id
      WHERE c.slug = 'combos' AND p.status = 'active'
      ORDER BY p.name
    `);
    const comboIds = comboRes.rows.map((r) => r.id);

    // 8. Seed all 8 offers (ON CONFLICT DO NOTHING so admin edits are never overwritten!)
    const offerIdByKey = {};
    for (const offer of OFFER_SEEDS) {
      const cfg =
        offer.key === "combo" ? { ...offer.configJson, eligibleComboIds: comboIds } : offer.configJson;
      const expiresAt = new Date(Date.now() + offer.expiryDays * 24 * 60 * 60 * 1000);
      const res = await client.query(
        `INSERT INTO promotional_offers
           (key, title, subtitle, description, coupon_code, discount_type, discount_value,
            min_order_amount, max_discount, usage_limit, per_user_limit, expiry_days, expires_at,
            is_active, is_auto_apply, is_product_credit, sort_order, config_json)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18::jsonb)
         ON CONFLICT (key) DO UPDATE SET updated_at = promotional_offers.updated_at
         RETURNING id, key`,
        [
          offer.key,
          offer.title,
          offer.subtitle,
          offer.description,
          offer.couponCode,
          offer.discountType,
          offer.discountValue,
          offer.minOrderAmount,
          offer.maxDiscount,
          offer.usageLimit,
          offer.perUserLimit,
          offer.expiryDays,
          expiresAt,
          offer.isActive,
          offer.isAutoApply,
          offer.isProductCredit,
          offer.sortOrder,
          JSON.stringify(cfg),
        ],
      );
      offerIdByKey[offer.key] = res.rows[0].id;
    }

    // 9. Seed / align campaign coupons (FRESH50, COMEBACK30, COMBO40) cleanly
    const campaignCoupons = [
      {
        code: "FRESH50",
        campaignKey: "first_order",
        title: "First Order — ₹50 OFF",
        description: "₹50 OFF on your first order above ₹299. First-time customers only.",
        discountType: "fixed_amount",
        discountValue: "50.00",
        minOrder: "299.00",
        maxDiscount: "50.00",
        usageLimit: 10000,
        perUserLimit: 1,
        rules: { firstOrderOnly: true },
        expiryDays: 365,
      },
      {
        code: "COMEBACK30",
        campaignKey: "second_order",
        title: "Second Order — ₹30 OFF",
        description: "₹30 OFF exclusively for returning customers placing their 2nd order.",
        discountType: "fixed_amount",
        discountValue: "30.00",
        minOrder: "199.00",
        maxDiscount: "30.00",
        usageLimit: 10000,
        perUserLimit: 1,
        rules: { secondOrderOnly: true },
        expiryDays: 365,
      },
      {
        code: "COMBO40",
        campaignKey: "combo",
        title: "Combo Special — ₹40 OFF",
        description: "₹40 OFF when purchasing 2 or more selected combo kits.",
        discountType: "fixed_amount",
        discountValue: "40.00",
        minOrder: "0.00",
        maxDiscount: "40.00",
        usageLimit: 10000,
        perUserLimit: 5,
        rules: { requiredComboQty: 2, eligibleComboIds: comboIds },
        expiryDays: 365,
      },
    ];

    for (const c of campaignCoupons) {
      const expiresAt = new Date(Date.now() + c.expiryDays * 24 * 60 * 60 * 1000);
      await client.query(
        `INSERT INTO coupons
           (coupon_code, title, description, discount_type, discount_value, minimum_order_amount,
            maximum_discount, usage_limit, expiry_date, status, campaign_key, offer_id, per_user_limit, rules_json)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'active',$10,$11,$12,$13::jsonb)
         ON CONFLICT (coupon_code) DO UPDATE SET
           campaign_key = COALESCE(coupons.campaign_key, EXCLUDED.campaign_key),
           offer_id = COALESCE(coupons.offer_id, EXCLUDED.offer_id),
           minimum_order_amount = CASE WHEN coupons.coupon_code = 'FRESH50' THEN '299.00'::numeric ELSE coupons.minimum_order_amount END,
           expiry_date = CASE WHEN coupons.coupon_code = 'FRESH50' AND coupons.expiry_date < now() THEN EXCLUDED.expiry_date ELSE coupons.expiry_date END,
           rules_json = COALESCE(coupons.rules_json, EXCLUDED.rules_json),
           per_user_limit = CASE WHEN coupons.coupon_code = 'FRESH50' THEN 1 ELSE coupons.per_user_limit END,
           updated_at = now()`,
        [
          c.code,
          c.title,
          c.description,
          c.discountType,
          c.discountValue,
          c.minOrder,
          c.maxDiscount,
          c.usageLimit,
          expiresAt,
          c.campaignKey,
          offerIdByKey[c.campaignKey],
          c.perUserLimit,
          JSON.stringify(c.rules),
        ],
      );
    }

    await client.query("COMMIT");

    const offersCount = await client.query(`SELECT key, title, is_active, is_auto_apply, min_order_amount FROM promotional_offers ORDER BY sort_order`);
    const couponsCount = await client.query(`SELECT coupon_code, campaign_key, discount_type, discount_value, minimum_order_amount, status FROM coupons ORDER BY coupon_code`);
    console.log("MIGRATION COMPLETE ✅");
    console.log("PROMOTIONAL OFFERS:", offersCount.rows);
    console.log("COUPONS:", couponsCount.rows);
    console.log("COMBO PRODUCT IDS LINKED:", comboIds.length);
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("MIGRATION FAILED (rolled back safely):", err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

main();
