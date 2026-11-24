import { NextResponse, type NextRequest } from "next/server";
import { requestQuotationUnlock, requireQuotationAccess } from "@/services/quotationService";
import { ApiError } from "@/lib/apiError";
import { requireModuleAccess, toViewer } from "@/lib/permissions";

/** An employee asks Admin to unlock a locked quotation. Same visibility as opening it (their own
 * quotations), but allowed while locked — it's the one thing they can still do. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireModuleAccess(req, "Quotations", "canView");
    const { id } = await ctx.params;
    await requireQuotationAccess(id, toViewer(user), { allowLocked: true });
    const data = await requestQuotationUnlock(id, `${user.firstName} ${user.lastName}`.trim());
    return NextResponse.json({ success: true, message: "Unlock requested — Admin has been notified", data });
  } catch (err) {
    if (err instanceof ApiError) return NextResponse.json({ success: false, message: err.message, data: null }, { status: err.statusCode });
    console.error("[/api/admin/quotations/[id]/unlock-request] POST", err);
    return NextResponse.json({ success: false, message: "Internal error", data: null }, { status: 500 });
  }
}
