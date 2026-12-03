import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";

const CATALOG_VERSION_KEY = "catalog_version";
const VERSION_COALESCE_MS = 400; // Coalesce concurrent checks within the same page render

type CachedCatalogState = {
  version: string;
  lastCheckedAt: number;
  categories?: any[];
  counts?: { productCount: number; organicCount: number };
  lists: Map<string, { items: any[]; total: number }>;
  productsBySlug: Map<string, any>;
  related: Map<string, any[]>;
};

const g = globalThis as typeof globalThis & {
  __VF_CATALOG_CACHE__?: CachedCatalogState;
};

function getCacheState(): CachedCatalogState {
  if (!g.__VF_CATALOG_CACHE__) {
    g.__VF_CATALOG_CACHE__ = {
      version: "0",
      lastCheckedAt: 0,
      lists: new Map(),
      productsBySlug: new Map(),
      related: new Map(),
    };
  }
  return g.__VF_CATALOG_CACHE__;
}

function resetBuckets(state: CachedCatalogState, nextVersion: string) {
  state.version = nextVersion;
  state.categories = undefined;
  state.counts = undefined;
  state.lists.clear();
  state.productsBySlug.clear();
  state.related.clear();
}

/**
 * Resolve current catalog_version from PostgreSQL (coalesced over short SSR render bursts)
 * and reset in-memory buckets automatically if another instance / script bumped it.
 */
export async function syncCatalogCacheVersion(): Promise<CachedCatalogState> {
  const state = getCacheState();
  const now = Date.now();
  if (now - state.lastCheckedAt < VERSION_COALESCE_MS && state.version !== "0") {
    return state;
  }

  try {
    const [row] = await db
      .select({ value: appSettings.value })
      .from(appSettings)
      .where(eq(appSettings.key, CATALOG_VERSION_KEY))
      .limit(1);

    const dbVer = row?.value || "1";
    if (state.version !== dbVer) {
      resetBuckets(state, dbVer);
    }
    state.lastCheckedAt = now;
  } catch {
    // Keep existing version if DB version check fails cleanly
    state.lastCheckedAt = now;
  }

  return state;
}

/**
 * Immediately invalidate in-memory catalog cache AND persist a fresh catalog_version in PostgreSQL
 * so admin price/stock/product saves propagate instantaneously across all routes & instances.
 */
export async function invalidateCatalogCache(): Promise<string> {
  const nextVersion = String(Date.now());
  const state = getCacheState();
  resetBuckets(state, nextVersion);
  state.lastCheckedAt = Date.now();

  try {
    await db
      .insert(appSettings)
      .values({ key: CATALOG_VERSION_KEY, value: nextVersion })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value: nextVersion, updatedAt: sql`NOW()` },
      });
  } catch (err) {
    console.warn("Failed to persist catalog_version bump:", err);
  }

  return nextVersion;
}
