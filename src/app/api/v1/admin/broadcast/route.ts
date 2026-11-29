import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { appSettings, notifications, profiles } from "@/db/schema";
import { handle, ok, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";

export const dynamic = "force-dynamic";

type CampaignRecord = {
  id: string;
  title: string;
  targetAudience: string;
  sentAt: string;
  deliveredCount: number;
  convertedCount: number;
};

export async function GET() {
  return handle(async () => {
    await requirePermission("coupons.*");
    const [row] = await db.select().from(appSettings).where(eq(appSettings.key, "marketing_campaigns")).limit(1);
    const campaigns: CampaignRecord[] = row?.value ? JSON.parse(row.value) : [];
    return ok(campaigns);
  });
}

const broadcastSchema = z.object({
  title: z.string().trim().min(2).max(160),
  message: z.string().trim().min(3).max(1000),
  targetAudience: z.string().trim().min(2).max(120),
});

export async function POST(request: Request) {
  return handle(async () => {
    await requirePermission("coupons.*");
    const payload = await parseBody(request, broadcastSchema);

    const customerRows = await db
      .select({ id: profiles.id })
      .from(profiles)
      .where(eq(profiles.role, "customer"));

    if (customerRows.length > 0) {
      await db.insert(notifications).values(
        customerRows.map((c) => ({
          profileId: c.id,
          title: payload.title,
          message: payload.message,
          notificationType: "promotion" as const,
          channel: "in_app",
        })),
      );
    }

    const [row] = await db.select().from(appSettings).where(eq(appSettings.key, "marketing_campaigns")).limit(1);
    const existing: CampaignRecord[] = row?.value ? JSON.parse(row.value) : [];

    const createdCampaign: CampaignRecord = {
      id: `camp-${Date.now()}`,
      title: payload.title,
      targetAudience: payload.targetAudience,
      sentAt: new Date().toLocaleString("en-IN"),
      deliveredCount: customerRows.length,
      convertedCount: 0,
    };

    const next = [createdCampaign, ...existing].slice(0, 30);
    await db
      .insert(appSettings)
      .values({ key: "marketing_campaigns", value: JSON.stringify(next), updatedAt: new Date() })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value: JSON.stringify(next), updatedAt: new Date() },
      });

    return ok(createdCampaign);
  });
}
