import { NextResponse, type NextRequest } from "next/server";
import { listQuotationUnlockRequests } from "@/services/quotationService";
import { ApiError } from "@/lib/apiError";
import { requireAdmin } from "@/lib/permissions";

/** Admin-only: locked quotations an employee has asked to unlock. Surfaced in the account-menu
 * notification list, each linking to the booking where the Unlock button is. */
export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req);
    const data = await listQuotationUnlockRequests();
    return NextResponse.json({ success: true, message: "OK", data });
  } catch (err) {
    if (err instanceof ApiError) return NextResponse.json({ success: false, message: err.message, data: null }, { status: err.statusCode });
    console.error("[/api/admin/notifications/quotation-unlock-requests] GET", err);
    return NextResponse.json({ success: false, message: "Internal error", data: null }, { status: 500 });
  }
}
