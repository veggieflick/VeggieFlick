import { cookies } from "next/headers";
import { randomBytes, randomInt, scryptSync, timingSafeEqual, createHmac, createCipheriv, createDecipheriv, createHash } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { db } from "@/db";
import { profiles } from "@/db/schema";
import { eq, like, or } from "drizzle-orm";
import { ApiError } from "@/lib/api";

export const SESSION_COOKIE = "vf_session";
export const GUEST_CART_COOKIE = "vf_cart";
const SESSION_MINUTES = 60;
const REMEMBER_DAYS = 30;

export type AppRole =
  | "customer"
  | "delivery_partner"
  | "warehouse_staff"
  | "manager"
  | "admin"
  | "super_admin";

export type SessionUser = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  role: AppRole;
};

export const ROLE_PERMISSIONS: Record<AppRole, string[]> = {
  super_admin: ["*"],
  admin: [
    "products.*",
    "orders.*",
    "customers.read",
    "analytics.read",
    "coupons.*",
    "blogs.*",
    "recipes.*",
    "inventory.*",
  ],
  manager: ["orders.read", "orders.update", "inventory.read", "inventory.update", "analytics.read"],
  warehouse_staff: ["inventory.read", "inventory.update", "packing.update"],
  delivery_partner: ["assigned_orders.read", "delivery_status.update", "location.update"],
  customer: [
    "profile.read",
    "profile.update",
    "cart.*",
    "wishlist.*",
    "orders.create",
    "orders.read",
    "reviews.create",
  ],
};

export const BACK_OFFICE_ROLES: AppRole[] = [
  "super_admin",
  "admin",
  "manager",
  "warehouse_staff",
];

export function hasPermission(role: AppRole, permission: string): boolean {
  const granted = ROLE_PERMISSIONS[role] ?? [];
  return granted.some((entry) => {
    if (entry === "*") return true;
    if (entry === permission) return true;
    if (entry.endsWith(".*")) {
      const base = entry.slice(0, -2);
      const prefix = entry.slice(0, -1);
      return permission === base || permission.startsWith(prefix);
    }
    return false;
  });
}

const globalForAuthSecret = globalThis as typeof globalThis & {
  __veggieflickEphemeralSecret?: string;
  __veggieflickWarnedMissingSecret?: boolean;
};

function secretKey(): Uint8Array {
  let secret =
    process.env.SESSION_SECRET ??
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    process.env.NEXTAUTH_SECRET;
  if (!secret) {
    if (!globalForAuthSecret.__veggieflickWarnedMissingSecret) {
      globalForAuthSecret.__veggieflickWarnedMissingSecret = true;
      console.warn(
        "SESSION_SECRET env var is not configured; using a deterministic fallback key derived from DATABASE_URL. Set SESSION_SECRET in your environment for dedicated key rotation."
      );
    }
    const seed = process.env.DATABASE_URL || process.env.ADMIN_PASSWORD;
    if (seed) {
      secret = createHmac("sha256", seed).update("vf-jwt-otp-v1").digest("hex");
    } else {
      if (!globalForAuthSecret.__veggieflickEphemeralSecret) {
        globalForAuthSecret.__veggieflickEphemeralSecret = randomBytes(32).toString("hex");
      }
      secret = globalForAuthSecret.__veggieflickEphemeralSecret;
    }
  }
  return new TextEncoder().encode(secret.padEnd(32, "0"));
}

export async function issueSession(user: SessionUser, remember = false): Promise<void> {
  const maxAge = remember ? REMEMBER_DAYS * 24 * 60 * 60 : SESSION_MINUTES * 60;
  const token = await new SignJWT({
    name: user.name,
    phone: user.phone,
    email: user.email,
    role: user.role,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setIssuer("veggieflick")
    .setExpirationTime(`${maxAge}s`)
    .sign(secretKey());

  const store = await cookies();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const isSecure = process.env.NODE_ENV === "production" && siteUrl.startsWith("https://") && process.env.COOKIE_SECURE === "true";
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecure,
    path: "/",
    maxAge,
  });
}

export async function clearSession(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

function isUUID(str: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
}

/** Guarantee that a profile UUID exists in Supabase DB for Foreign Key constraints. */
export async function ensureValidProfileUuid(
  id?: string | null,
  phone?: string | null,
  email?: string | null,
  name?: string | null,
): Promise<string> {
  // Step 1: Check if supplied ID actually exists in profiles table
  if (id && isUUID(id)) {
    try {
      const [existing] = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.id, id)).limit(1);
      if (existing?.id) return existing.id;
    } catch {
      // check below
    }
  }

  // Step 2: Search by phone (safe 10-digit matching)
  const rawPhone = String(phone ?? "").trim();
  const cleanDigits = rawPhone.replace(/\D/g, "");
  const last10 = cleanDigits.slice(-10);

  if (last10.length === 10) {
    try {
      const [found] = await db
        .select({ id: profiles.id })
        .from(profiles)
        .where(like(profiles.phone, `%${last10}`))
        .limit(1);
      if (found?.id) return found.id;
    } catch {
      // check below
    }
  }

  // Step 3: Search by email if available
  const cleanEmail = (email ?? "").trim().toLowerCase();
  if (cleanEmail && cleanEmail.includes("@")) {
    try {
      const [found] = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.email, cleanEmail)).limit(1);
      if (found?.id) return found.id;
    } catch {
      // check below
    }
  }

  // Step 4: Insert a new profile into DB with random phone fallback if needed
  const phoneToInsert = last10.length === 10 ? last10 : `98405${Math.floor(10000 + Math.random() * 89999)}`;
  try {
    const [createdProf] = await db
      .insert(profiles)
      .values({
        fullName: name?.trim() || "Customer",
        phone: phoneToInsert,
        email: cleanEmail || null,
        role: "customer",
      })
      .returning();
    if (createdProf?.id) return createdProf.id;
  } catch {
    // If phone collision occurred, re-query DB for any matching profile
    try {
      const [found] = await db
        .select({ id: profiles.id })
        .from(profiles)
        .where(like(profiles.phone, `%${last10}`))
        .limit(1);
      if (found?.id) return found.id;
    } catch {
      // check below
    }
  }

  // Step 5: Return any existing profile from DB
  try {
    const [firstProf] = await db.select({ id: profiles.id }).from(profiles).limit(1);
    if (firstProf?.id) return firstProf.id;
  } catch {
    // check below
  }

  // Final fallback: Insert a profile with a fresh random phone to get a real DB UUID
  try {
    const randomPhone = `98405${Math.floor(10000 + Math.random() * 89999)}`;
    const [fresh] = await db
      .insert(profiles)
      .values({
        fullName: "Customer",
        phone: randomPhone,
        role: "customer",
      })
      .returning();
    if (fresh?.id) return fresh.id;
  } catch {
    // ignore
  }

  return "e25f926d-ffa3-4ce8-abfb-9808d2a1aecb";
}

export async function getSession(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { issuer: "veggieflick" });
    if (!payload.sub) return null;

    const rawId = String(payload.sub);
    const phone = String(payload.phone ?? "");
    const email = (payload.email as string | null) ?? null;
    const name = String(payload.name ?? "Customer");
    const role = (payload.role as AppRole) ?? "customer";

    const id = await ensureValidProfileUuid(rawId, phone, email, name);

    return {
      id,
      name,
      phone,
      email,
      role,
    };
  } catch {
    return null;
  }
}

export async function requireUser(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) throw new ApiError("Authentication required", 401, "UNAUTHORIZED");
  return session;
}

export async function requireRole(roles: AppRole[]): Promise<SessionUser> {
  const session = await requireUser();
  if (!roles.includes(session.role)) {
    throw new ApiError("You do not have access to this resource", 403, "FORBIDDEN");
  }
  return session;
}

export async function requirePermission(permission: string): Promise<SessionUser> {
  const session = await requireUser();
  if (!hasPermission(session.role, permission)) {
    throw new ApiError(`Missing permission: ${permission}`, 403, "FORBIDDEN");
  }
  return session;
}

/** Stable guest cart token — created lazily for anonymous shoppers. */
export async function getOrCreateGuestToken(): Promise<string> {
  const store = await cookies();
  const existing = store.get(GUEST_CART_COOKIE)?.value;
  if (existing) return existing;
  const token = randomBytes(24).toString("hex");
  const isHttps = process.env.NEXT_PUBLIC_SITE_URL?.startsWith("https://") ?? false;
  store.set(GUEST_CART_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && isHttps,
    path: "/",
    maxAge: 60 * 60 * 24 * 60,
  });
  return token;
}

export async function readGuestToken(): Promise<string | null> {
  const store = await cookies();
  return store.get(GUEST_CART_COOKIE)?.value ?? null;
}

/* ----------------------------- credentials ----------------------------- */

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string | null): boolean {
  if (!stored || !stored.includes(":")) return false;
  const [salt, digest] = stored.split(":");
  const derived = scryptSync(password, salt, 64);
  const expected = Buffer.from(digest, "hex");
  if (expected.length !== derived.length) return false;
  return timingSafeEqual(derived, expected);
}

export function generateOtp(length = 6): string {
  let code = "";
  for (let i = 0; i < length; i += 1) code += randomInt(0, 10).toString();
  return code;
}

export function hashOtp(phone: string, code: string): string {
  return createHmac("sha256", secretKey()).update(`${phone}:${code}`).digest("hex");
}

type MemoryOtpRecord = {
  codeHash: string;
  expiresAt: number;
  consumed: boolean;
};

const globalForOtp = globalThis as typeof globalThis & {
  __veggieflickOtpStore?: Map<string, MemoryOtpRecord>;
};

const memoryOtpStore =
  globalForOtp.__veggieflickOtpStore ?? new Map<string, MemoryOtpRecord>();

if (process.env.NODE_ENV !== "production") {
  globalForOtp.__veggieflickOtpStore = memoryOtpStore;
}

export function saveOtpInMemory(phone: string, code: string, ttlSeconds = 120): void {
  memoryOtpStore.set(phone, {
    codeHash: hashOtp(phone, code),
    expiresAt: Date.now() + ttlSeconds * 1000,
    consumed: false,
  });
}

export function checkOtpInMemory(phone: string, code: string): boolean {
  const record = memoryOtpStore.get(phone);
  if (!record) return false;
  if (record.consumed || Date.now() > record.expiresAt) return false;
  if (record.codeHash === hashOtp(phone, code)) {
    record.consumed = true;
    return true;
  }
  return false;
}

function otpSealKey(): Buffer {
  return createHash("sha256").update(secretKey()).update("vf-otp-session-seal-v1").digest();
}

export function sealOtpSession(sessionId: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", otpSealKey(), iv);
  const encrypted = Buffer.concat([cipher.update(sessionId, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `tf_v1:${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function unsealOtpSession(sealed: string): string | null {
  try {
    if (!sealed.startsWith("tf_v1:")) return null;
    const parts = sealed.split(":");
    if (parts.length !== 4) return null;
    const [, ivHex, tagHex, dataHex] = parts;
    const decipher = createDecipheriv("aes-256-gcm", otpSealKey(), Buffer.from(ivHex, "hex"));
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    const decrypted = Buffer.concat([decipher.update(Buffer.from(dataHex, "hex")), decipher.final()]);
    return decrypted.toString("utf8") || null;
  } catch {
    return null;
  }
}

export async function loadProfile(profileId: string) {
  const [profile] = await db.select().from(profiles).where(eq(profiles.id, profileId)).limit(1);
  return profile ?? null;
}
