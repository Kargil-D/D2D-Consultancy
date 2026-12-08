import { withApiHandler, ok } from "@/lib/apiHandler";
import { requireAnyModuleAccess, toViewer } from "@/lib/permissions";
import { getPaymentLink } from "@/services/paymentGatewayService";

export const runtime = "nodejs";

/**
 * @swagger
 * /api/admin/payment-links/{id}:
 *   get:
 *     summary: Get one payment link
 *     tags: [Payments]
 *     responses:
 *       200:
 *         description: Payment link
 *       404:
 *         description: Not found or not visible to the caller
 */
export const GET = withApiHandler<{ params: Promise<{ id: string }> }>("[/api/admin/payment-links/[id]] GET", async (req, ctx) => {
  const user = await requireAnyModuleAccess(req, ["Leads", "Bookings"], "canView");
  const { id } = await ctx.params;
  return ok(await getPaymentLink(id, toViewer(user)));
});
