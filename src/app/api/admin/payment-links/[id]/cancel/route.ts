import { withApiHandler, ok } from "@/lib/apiHandler";
import { requireAnyModuleAccess, toViewer } from "@/lib/permissions";
import { cancelPaymentLink } from "@/services/paymentGatewayService";

export const runtime = "nodejs";

/**
 * @swagger
 * /api/admin/payment-links/{id}/cancel:
 *   post:
 *     summary: Expire an unpaid payment link at Omniware so it can no longer be paid
 *     tags: [Payments]
 *     responses:
 *       200:
 *         description: Link cancelled
 */
export const POST = withApiHandler<{ params: Promise<{ id: string }> }>("[/api/admin/payment-links/[id]/cancel] POST", async (req, ctx) => {
  const user = await requireAnyModuleAccess(req, ["Leads", "Bookings"], "canEdit");
  const { id } = await ctx.params;
  return ok(await cancelPaymentLink(id, toViewer(user), `${user.firstName} ${user.lastName}`.trim()), "Payment link cancelled");
});
