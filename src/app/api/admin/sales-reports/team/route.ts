import { withApiHandler, ok } from "@/lib/apiHandler";
import { requireModuleAccess } from "@/lib/permissions";
import { ReportDateQuerySchema, SalesDayReviewSchema } from "@/lib/validation/salesReport";
import { getTeamReview, markDayReviewed } from "@/services/salesReportService";

export const runtime = "nodejs";

/** TL Review — every salesperson's numbers and evening remarks for one day. */
export const GET = withApiHandler("[/api/admin/sales-reports/team] GET", async (req) => {
  await requireModuleAccess(req, "SalesReports", "canView");
  const { date } = ReportDateQuerySchema.parse({ date: new URL(req.url).searchParams.get("date") ?? undefined });
  return ok(await getTeamReview(date));
});

/** Marks a day as reviewed by the TL, with optional comments. */
export const POST = withApiHandler("[/api/admin/sales-reports/team] POST", async (req) => {
  const user = await requireModuleAccess(req, "SalesReports", "canEdit");
  const { date, comments } = SalesDayReviewSchema.parse(await req.json());
  return ok(await markDayReviewed(date, comments, `${user.firstName} ${user.lastName}`.trim()), "Marked as reviewed");
});
