import type { NextRequest } from "next/server";
import { withApiHandler, ok } from "@/lib/apiHandler";
import { requireAnyModuleAccess, toViewer } from "@/lib/permissions";
import { PaymentLinkCreateSchema } from "@/lib/validation/paymentLink";
import { createPaymentLink, listPaymentLinks } from "@/services/paymentGatewayService";
import type { GatewayPaymentStatus } from "@/generated/prisma/client";

export const runtime = "nodejs";

const STATUSES: GatewayPaymentStatus[] = ["Pending", "Success", "Failed", "Cancelled", "Expired"];

/** Public origin Omniware sends the customer back to — APP_BASE_URL in production, else this request's origin. */
function publicBaseUrl(req: NextRequest) {
  return (process.env.APP_BASE_URL ?? new URL(req.url).origin).replace(/\/+$/, "");
}

/**
 * @swagger
 * /api/admin/payment-links:
 *   get:
 *     summary: List Omniware payment links with this month's collection summary
 *     tags: [Payments]
 *     responses:
 *       200:
 *         description: Paginated payment links + summary
 *   post:
 *     summary: Create an Omniware payment link (optionally tied to a booking) and optionally email it
 *     tags: [Payments]
 *     responses:
 *       200:
 *         description: Created link (emailError is set if the link was created but the email failed)
 *       502:
 *         description: Payment gateway rejected the request
 *       503:
 *         description: Omniware credentials not configured
 */
export const GET = withApiHandler("[/api/admin/payment-links] GET", async (req) => {
  const user = await requireAnyModuleAccess(req, ["Leads", "Bookings"], "canView");
  const url = new URL(req.url);
  const statusParam = url.searchParams.get("status") as GatewayPaymentStatus | null;
  const data = await listPaymentLinks(
    {
      search: url.searchParams.get("search") ?? undefined,
      status: statusParam && STATUSES.includes(statusParam) ? statusParam : undefined,
      page: Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1),
      pageSize: Math.min(50, Math.max(1, Number(url.searchParams.get("pageSize") ?? "10") || 10)),
    },
    toViewer(user),
  );
  return ok(data);
});

export const POST = withApiHandler("[/api/admin/payment-links] POST", async (req) => {
  const user = await requireAnyModuleAccess(req, ["Leads", "Bookings"], "canAdd");
  const input = PaymentLinkCreateSchema.parse(await req.json());
  const result = await createPaymentLink(input, {
    viewer: toViewer(user),
    createdByName: `${user.firstName} ${user.lastName}`.trim(),
    baseUrl: publicBaseUrl(req),
  });
  return ok(result, "Payment link created");
});
