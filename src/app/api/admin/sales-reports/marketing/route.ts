import { withApiHandler, ok } from "@/lib/apiHandler";
import { requireModuleAccess } from "@/lib/permissions";
import { ReportDateQuerySchema } from "@/lib/validation/salesReport";
import { getMarketingReview } from "@/services/salesReportService";

export const runtime = "nodejs";

/** Marketing Review — day-wise lead quality for the week ending ?date=, plus that day by destination. */
export const GET = withApiHandler("[/api/admin/sales-reports/marketing] GET", async (req) => {
  await requireModuleAccess(req, "SalesReports", "canView");
  const { date } = ReportDateQuerySchema.parse({ date: new URL(req.url).searchParams.get("date") ?? undefined });
  return ok(await getMarketingReview(date));
});
