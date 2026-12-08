import { withApiHandler, ok } from "@/lib/apiHandler";
import { requireAnyModuleAccess, toViewer } from "@/lib/permissions";
import { searchBookingsForPaymentLink } from "@/services/paymentGatewayService";

export const runtime = "nodejs";

/**
 * @swagger
 * /api/admin/payment-links/booking-options:
 *   get:
 *     summary: Search bookings (visible to the caller) to attach a payment link to, with total/received/balance
 *     tags: [Payments]
 *     responses:
 *       200:
 *         description: Up to 10 matching bookings
 */
export const GET = withApiHandler("[/api/admin/payment-links/booking-options] GET", async (req) => {
  const user = await requireAnyModuleAccess(req, ["Leads", "Bookings"], "canView");
  const search = new URL(req.url).searchParams.get("search") ?? "";
  return ok(await searchBookingsForPaymentLink(search, toViewer(user)));
});
