import { withApiHandler, ok } from "@/lib/apiHandler";
import { requireModuleAccess, toViewer } from "@/lib/permissions";
import { requireLeadAccess } from "@/services/leadService";
import { LeadDailyUpdateSchema } from "@/lib/validation/salesReport";
import { saveLeadDailyUpdate } from "@/services/salesReportService";

export const runtime = "nodejs";

/** Saves today's update for one lead — only on a lead the caller can see (their own, or any for Admin). */
export const PUT = withApiHandler<{ params: Promise<{ leadId: string }> }>(
  "[/api/admin/sales-reports/my-leads/[leadId]] PUT",
  async (req, ctx) => {
    const user = await requireModuleAccess(req, "Leads", "canEdit");
    const { leadId } = await ctx.params;
    await requireLeadAccess(leadId, toViewer(user));
    const input = LeadDailyUpdateSchema.parse(await req.json());
    return ok(await saveLeadDailyUpdate(leadId, user.id, input), "Saved");
  },
);
