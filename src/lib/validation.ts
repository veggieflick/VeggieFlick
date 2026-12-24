import { z } from "zod";

export const phoneSchema = z
  .string()
  .trim()
  .transform((val) => {
    const digits = val.replace(/\D/g, "");
    if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
    if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
    return digits;
  })
  .refine((val) => /^[6-9]\d{9}$/.test(val), "Enter a valid 10-digit Indian mobile number");

export const uuidSchema = z.string().trim().min(1, "Invalid identifier");

export const sendOtpSchema = z
  .object({
    phone: phoneSchema.optional(),
    email: z.string().trim().email("Please enter a valid email address").optional(),
    fullName: z.string().trim().min(2).max(80).optional(),
  })
  .refine((data) => Boolean(data.phone || data.email), {
    message: "Either mobile number or email address is required",
  });

export const verifyOtpSchema = z
  .object({
    phone: phoneSchema.optional(),
    email: z.string().trim().email("Please enter a valid email address").optional(),
    code: z.string().trim().regex(/^\d{6}$/, "OTP must be 6 digits"),
    fullName: z.string().trim().min(2).max(80).optional(),
    rememberMe: z.boolean().optional().default(false),
  })
  .refine((data) => Boolean(data.phone || data.email), {
    message: "Either mobile number or email address is required",
  });

export const adminLoginSchema = z.object({
  email: z.string().trim().min(3, "Enter a valid username or email"),
  password: z.string().min(6, "Password must be at least 6 characters"),
  totp: z.string().trim().optional(),
});

export const productQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(60).default(12),
  category: z.string().trim().optional(),
  subCategory: z.string().trim().optional(),
  brand: z.string().trim().optional(),
  search: z.string().trim().max(120).optional(),
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  organic: z.enum(["true", "false"]).optional(),
  bestSeller: z.enum(["true", "false"]).optional(),
  featured: z.enum(["true", "false"]).optional(),
  freshToday: z.enum(["true", "false"]).optional(),
  cut: z.enum(["true", "false"]).optional(),
  inStock: z.enum(["true", "false"]).optional(),
  minDiscount: z.coerce.number().min(0).max(100).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  sort: z
    .enum(["popularity", "newest", "price_asc", "price_desc", "discount", "rating"])
    .default("popularity"),
});

export type ProductQuery = z.infer<typeof productQuerySchema>;

export const addToCartSchema = z.object({
  productId: uuidSchema,
  variantId: uuidSchema,
  quantity: z.coerce.number().int().min(1).max(20).default(1),
  customWeight: z.string().trim().max(40).optional(),
  customPrice: z.coerce.number().min(0).max(100000).optional(),
  customIngredients: z.array(z.string().trim().max(80)).max(30).optional(),
});

export const updateCartSchema = z.object({
  itemId: uuidSchema,
  quantity: z.coerce.number().int().min(0).max(20),
});

export const couponSchema = z.object({
  code: z.string().trim().min(3).max(40).toUpperCase(),
});

export const addressSchema = z.object({
  addressType: z.enum(["home", "work", "other"]).default("home"),
  contactName: z.string().trim().min(2).max(120),
  contactPhone: phoneSchema,
  doorNo: z.string().trim().min(1).max(60),
  street: z.string().trim().min(2).max(160),
  area: z.string().trim().min(2).max(120),
  city: z.string().trim().min(2).max(80).default("Chennai"),
  state: z.string().trim().min(2).max(80).default("Tamil Nadu"),
  postalCode: z.string().trim().regex(/^\d{6}$/, "Enter a valid 6 digit pincode"),
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
  isDefault: z.boolean().optional().default(false),
});

export const checkoutSchema = z.object({
  addressId: z.string().trim().min(1, "Address is required"),
  deliverySlotId: z.string().trim().min(1, "Delivery slot is required"),
  paymentMethod: z.enum(["cod", "upi", "card", "netbanking", "wallet", "razorpay"]),
  notes: z.string().trim().max(400).optional(),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
});

export const reviewSchema = z.object({
  productId: uuidSchema,
  rating: z.coerce.number().int().min(1).max(5),
  reviewTitle: z.string().trim().min(3).max(160),
  review: z.string().trim().min(5).max(1200),
});

export const radiusSchema = z.object({
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
});

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export const adminOrderUpdateSchema = z.object({
  orderStatus: z.enum([
    "placed",
    "confirmed",
    "packed",
    "out_for_delivery",
    "delivered",
    "cancelled",
    "returned",
  ]),
  note: z.string().trim().max(240).optional(),
});

export const inventoryUpdateSchema = z.object({
  variantId: uuidSchema,
  availableStock: z.coerce.number().int().min(0).max(100000),
  reorderLevel: z.coerce.number().int().min(0).max(10000).optional(),
});

export const productCreateSchema = z
  .object({
    name: z.string().trim().min(2).max(180),
    categoryId: uuidSchema,
    emoji: z.string().trim().min(1).max(32).default("vegetables"),
    shortDescription: z.string().trim().min(5).max(300),
    description: z.string().trim().min(10).max(4000),
    origin: z.string().trim().max(120).optional(),
    isOrganic: z.boolean().optional().default(false),
    isFeatured: z.boolean().optional().default(false),
    variantName: z.string().trim().min(1).max(80).default("500 g"),
    weight: z.coerce.number().min(0.01).max(100),
    unit: z.enum(["g", "kg", "pc", "bunch", "pack", "ml", "l"]).default("g"),
    mrp: z.coerce.number().min(1).max(100000),
    sellingPrice: z.coerce.number().min(1).max(100000),
    availableStock: z.coerce.number().int().min(0).max(100000).default(50),
  })
  .refine((data) => data.sellingPrice <= data.mrp, {
    message: "Selling price cannot exceed MRP",
    path: ["sellingPrice"],
  });

export const couponCreateSchema = z.object({
  couponCode: z.string().trim().min(3).max(40).toUpperCase(),
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(600).optional(),
  discountType: z.enum(["percentage", "fixed_amount", "free_delivery"]),
  discountValue: z.coerce.number().min(0).max(100000),
  minimumOrderAmount: z.coerce.number().min(0).max(100000).default(0),
  maximumDiscount: z.coerce.number().min(0).max(100000).optional().nullable(),
  usageLimit: z.coerce.number().int().min(1).max(1000000).default(1000),
  perUserLimit: z.coerce.number().int().min(1).max(1000).default(1),
  expiryDays: z.coerce.number().int().min(1).max(730).default(30),
  expiryDate: z.string().trim().optional(),
  campaignKey: z.string().trim().max(64).optional().nullable(),
  assignedProfileId: z.string().trim().uuid().optional().nullable(),
  assignedPhone: z.string().trim().max(20).optional().nullable(),
  isProductCredit: z.boolean().optional().default(false),
  rulesJson: z
    .object({
      firstOrderOnly: z.boolean().optional(),
      secondOrderOnly: z.boolean().optional(),
      requiredComboQty: z.coerce.number().int().min(0).max(50).optional(),
      eligibleComboIds: z.array(z.string().trim().min(1)).optional(),
      eligibleProductIds: z.array(z.string().trim().min(1)).optional(),
      freeProductId: z.string().trim().nullable().optional(),
      freeVariantId: z.string().trim().nullable().optional(),
      freeProductName: z.string().trim().nullable().optional(),
      dailyCodeDate: z.string().trim().nullable().optional(),
    })
    .optional()
    .nullable(),
});

export const offerUpdateSchema = z.object({
  id: z.string().trim().uuid(),
  title: z.string().trim().min(2).max(160).optional(),
  subtitle: z.string().trim().max(240).nullable().optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  couponCode: z.string().trim().max(40).nullable().optional(),
  discountType: z.enum(["percentage", "fixed_amount", "free_delivery"]).optional(),
  discountValue: z.coerce.number().min(0).max(100000).optional(),
  minOrderAmount: z.coerce.number().min(0).max(100000).optional(),
  maxDiscount: z.coerce.number().min(0).max(100000).nullable().optional(),
  usageLimit: z.coerce.number().int().min(1).max(1000000).optional(),
  perUserLimit: z.coerce.number().int().min(1).max(1000).optional(),
  expiryDays: z.coerce.number().int().min(1).max(730).optional(),
  startsAt: z.string().trim().nullable().optional(),
  expiresAt: z.string().trim().nullable().optional(),
  isActive: z.boolean().optional(),
  isAutoApply: z.boolean().optional(),
  isProductCredit: z.boolean().optional(),
  configJson: z.record(z.string(), z.unknown()).optional(),
});

export const rewardClaimCreateSchema = z
  .object({
    claimType: z.enum(["instagram", "whatsapp"]),
    customerName: z.string().trim().min(2).max(160),
    customerPhone: phoneSchema,
    orderIdentifier: z.string().trim().min(3).max(60),
    instagramPostUrl: z.string().trim().max(500).optional(),
    screenshotUrl: z.string().trim().max(500).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.claimType === "instagram") {
      if (!val.instagramPostUrl || !/^https?:\/\/(www\.)?instagram\.com\/.+/i.test(val.instagramPostUrl)) {
        ctx.addIssue({
          code: "custom",
          path: ["instagramPostUrl"],
          message: "Enter a valid Instagram post or Reel URL (https://www.instagram.com/...)",
        });
      }
    }
    if (val.claimType === "whatsapp") {
      if (!val.screenshotUrl || (!val.screenshotUrl.startsWith("/api/v1/media/") && !/^https?:\/\//i.test(val.screenshotUrl))) {
        ctx.addIssue({
          code: "custom",
          path: ["screenshotUrl"],
          message: "Please upload a screenshot of your WhatsApp Status",
        });
      }
    }
  });

export const adminRewardActionSchema = z.object({
  id: z.string().trim().uuid(),
  action: z.enum(["approve", "reject", "generate_coupon", "mark_sent", "mark_expired", "send_whatsapp_api"]),
  rejectionReason: z.string().trim().max(500).optional(),
  adminNotes: z.string().trim().max(500).optional(),
  expiryDays: z.coerce.number().int().min(1).max(365).optional(),
  minOrderAmount: z.coerce.number().min(0).max(100000).optional(),
  discountValue: z.coerce.number().min(1).max(50000).optional(),
});

export const newsletterSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
});

export const notificationReadSchema = z.object({ id: uuidSchema });
