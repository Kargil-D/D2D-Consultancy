import { withApiHandler, ok } from "@/lib/apiHandler";
import { requireModuleAccess } from "@/lib/permissions";
import { getMyLeadsToday } from "@/services/salesReportService";

export const runtime = "nodejs";

/** My Leads Today — the caller's own open leads with today's update on each. */
export const GET = withApiHandler("[/api/admin/sales-reports/my-leads] GET", async (req) => {
  const user = await requireModuleAccess(req, "Leads", "canView");
  return ok(await getMyLeadsToday(user.id));
});
