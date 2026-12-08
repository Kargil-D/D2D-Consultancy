import { withApiHandler, ok } from "@/lib/apiHandler";
import { requireAnyModuleAccess, toViewer } from "@/lib/permissions";
import { resendPaymentLinkEmail } from "@/services/paymentGatewayService";

export const runtime = "nodejs";

/**
 * @swagger
 * /api/admin/payment-links/{id}/resend-email:
 *   post:
 *     summary: Re-send an unpaid payment link to the customer's email
 *     tags: [Payments]
 *     responses:
 *       200:
 *         description: Email sent
 */
export const POST = withApiHandler<{ params: Promise<{ id: string }> }>("[/api/admin/payment-links/[id]/resend-email] POST", async (req, ctx) => {
  const user = await requireAnyModuleAccess(req, ["Leads", "Bookings"], "canEdit");
  const { id } = await ctx.params;
  return ok(await resendPaymentLinkEmail(id, toViewer(user)), "Email sent");
});
