import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { appSettings, auditLogs } from "@/db/schema";
import { handle, ok, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";

export const dynamic = "force-dynamic";

const ALLOWED_KEYS = [
  "store_status",
  "business_profile",
  "fee_structure",
  "delivery_partners",
  "whatsapp_config",
  "storefront_banners",
  "store_announcement",
  "app_integrations",
  "delivery_config",
  "storefront_reviews",
] as const;

export async function GET(request: Request) {
  return handle(async () => {
    await requirePermission("orders.read");
    const url = new URL(request.url);
    const keyParam = url.searchParams.get("key");

    if (keyParam) {
      const [row] = await db.select().from(appSettings).where(eq(appSettings.key, keyParam)).limit(1);
      return ok({ key: keyParam, value: row ? JSON.parse(row.value) : null });
    }

    const rows = await db
      .select()
      .from(appSettings)
      .where(inArray(appSettings.key, [...ALLOWED_KEYS]));
    const result: Record<string, unknown> = {};
    for (const r of rows) {
      try {
        result[r.key] = JSON.parse(r.value);
      } catch {
        result[r.key] = r.value;
      }
    }
    return ok(result);
  });
}

const saveSchema = z.object({
  key: z.enum(ALLOWED_KEYS),
  value: z.unknown(),
});

export async function POST(request: Request) {
  return handle(async () => {
    const session = await requirePermission("orders.update");
    const { key, value } = await parseBody(request, saveSchema);
    const serialized = JSON.stringify(value);

    await db
      .insert(appSettings)
      .values({ key, value: serialized, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value: serialized, updatedAt: new Date() },
      });

    await db
      .insert(auditLogs)
      .values({
        actorId: session.id.length === 36 ? session.id : null,
        action: `settings.${key}.update`,
        entity: "app_settings",
        entityId: key,
        metadata: { key },
      })
      .catch(() => undefined);

    return ok({ saved: true, key, value });
  });
}
