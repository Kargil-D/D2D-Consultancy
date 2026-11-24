import { NextResponse, type NextRequest } from "next/server";
import { ZodError } from "zod";
import { setQuotationLock } from "@/services/quotationService";
import { QuotationLockSchema } from "@/lib/validation/quotation";
import { ApiError } from "@/lib/apiError";
import { requireAdmin } from "@/lib/permissions";

/** Admin-only Lock/Unlock toggle (shown on the Booking screen). While locked, non-Admins can't open
 * the quotation at all — see requireQuotationAccess. `{ locked: true | false }`. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAdmin(req);
    const { id } = await ctx.params;
    const { locked } = QuotationLockSchema.parse(await req.json());
    const data = await setQuotationLock(id, locked, `${user.firstName} ${user.lastName}`.trim());
    return NextResponse.json({ success: true, message: locked ? "Quotation locked" : "Quotation unlocked", data });
  } catch (err) {
    if (err instanceof ApiError) return NextResponse.json({ success: false, message: err.message, data: null }, { status: err.statusCode });
    if (err instanceof ZodError) return NextResponse.json({ success: false, message: "Invalid payload", data: null }, { status: 400 });
    console.error("[/api/admin/quotations/[id]/lock] POST", err);
    return NextResponse.json({ success: false, message: "Internal error", data: null }, { status: 500 });
  }
}
