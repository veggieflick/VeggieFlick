import { handle, ok } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { getOffersCampaignReport } from "@/lib/services/offers";

export const dynamic = "force-dynamic";

/** GET /api/v1/admin/reports/offers — live campaign KPIs, revenue, customer coupon history & referral metrics. */
export async function GET() {
  return handle(async () => {
    await requirePermission("coupons.*");
    const report = await getOffersCampaignReport();
    return ok(report);
  });
}
