import { withApiHandler, ok } from "@/lib/apiHandler";
import { requireAnyModuleAccess, toViewer } from "@/lib/permissions";
import { refreshPaymentLinkStatus } from "@/services/paymentGatewayService";

export const runtime = "nodejs";

/**
 * @swagger
 * /api/admin/payment-links/{id}/refresh:
 *   post:
 *     summary: Re-check a link's status with Omniware's paymentstatus API and apply the result
 *     tags: [Payments]
 *     responses:
 *       200:
 *         description: Updated payment link
 */
export const POST = withApiHandler<{ params: Promise<{ id: string }> }>("[/api/admin/payment-links/[id]/refresh] POST", async (req, ctx) => {
  const user = await requireAnyModuleAccess(req, ["Leads", "Bookings"], "canView");
  const { id } = await ctx.params;
  return ok(await refreshPaymentLinkStatus(id, toViewer(user)), "Status refreshed");
});
