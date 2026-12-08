import { withApiHandler, ok } from "@/lib/apiHandler";
import { requireModuleAccess } from "@/lib/permissions";
import { EveningReportSubmitSchema, ReportDateQuerySchema } from "@/lib/validation/salesReport";
import { getEveningReport, submitEveningReport } from "@/services/salesReportService";

export const runtime = "nodejs";

/** The caller's own evening report (today unless ?date= is given). */
export const GET = withApiHandler("[/api/admin/sales-reports/evening] GET", async (req) => {
  const user = await requireModuleAccess(req, "Leads", "canView");
  const { date } = ReportDateQuerySchema.parse({ date: new URL(req.url).searchParams.get("date") ?? undefined });
  return ok(await getEveningReport(user.id, date));
});

/** Submits (or re-submits) today's evening report remarks. */
export const POST = withApiHandler("[/api/admin/sales-reports/evening] POST", async (req) => {
  const user = await requireModuleAccess(req, "Leads", "canView");
  const { remarks } = EveningReportSubmitSchema.parse(await req.json());
  return ok(await submitEveningReport(user.id, remarks), "Report submitted");
});
