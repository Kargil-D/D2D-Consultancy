import { NextResponse, type NextRequest } from "next/server";
import { readGatewayPayload } from "@/lib/omniware";
import { handleGatewayPayload } from "@/services/paymentGatewayService";

export const runtime = "nodejs";

function resultRedirect(req: NextRequest, orderId: string | null) {
  const url = new URL("/payment/result", req.url);
  if (orderId) url.searchParams.set("order", orderId);
  // 303 so the browser follows Omniware's POST with a GET.
  return NextResponse.redirect(url, 303);
}

/**
 * @swagger
 * /api/payments/omniware/return:
 *   post:
 *     summary: Omniware return URL — the customer's browser posts the payment result here; we verify it and redirect to /payment/result
 *     tags: [Payments]
 *     responses:
 *       303:
 *         description: Redirect to the payment result page
 */
export async function POST(req: NextRequest) {
  let orderId: string | null = null;
  try {
    const payload = await readGatewayPayload(req);
    orderId = payload.order_id ?? null;
    orderId = await handleGatewayPayload(payload);
  } catch (err) {
    // Never strand the customer on an error page mid-payment — the webhook/status check will settle it.
    console.error("[/api/payments/omniware/return] POST", err);
  }
  return resultRedirect(req, orderId);
}

export async function GET(req: NextRequest) {
  return resultRedirect(req, new URL(req.url).searchParams.get("order_id"));
}
