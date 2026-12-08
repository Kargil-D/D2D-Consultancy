import { NextResponse, type NextRequest } from "next/server";
import { readGatewayPayload, verifyOmniwareResponseHash } from "@/lib/omniware";
import { handleGatewayPayload } from "@/services/paymentGatewayService";

export const runtime = "nodejs";

/**
 * @swagger
 * /api/payments/omniware/callback:
 *   post:
 *     summary: Omniware server-to-server "Payment Callback URL" (guide §12.1) — configure this URL in the Omniware dashboard
 *     tags: [Payments]
 *     responses:
 *       200:
 *         description: Processed (idempotent — repeats are harmless)
 *       400:
 *         description: Hash did not verify
 *       500:
 *         description: Temporary failure — the gateway may retry
 */
export async function POST(req: NextRequest) {
  try {
    const payload = await readGatewayPayload(req);
    if (!verifyOmniwareResponseHash(payload)) {
      console.warn("[/api/payments/omniware/callback] invalid hash", { orderId: payload.order_id });
      return NextResponse.json({ success: false, message: "Invalid hash" }, { status: 400 });
    }
    await handleGatewayPayload(payload);
    return NextResponse.json({ success: true, message: "OK" });
  } catch (err) {
    console.error("[/api/payments/omniware/callback] POST", err);
    return NextResponse.json({ success: false, message: "Internal error" }, { status: 500 });
  }
}
