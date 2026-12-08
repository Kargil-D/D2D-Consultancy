import type { GatewayPaymentStatus } from "@/types/admin";

const STYLES: Record<GatewayPaymentStatus, { label: string; cls: string }> = {
  Pending: { label: "Awaiting payment", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  Success: { label: "Paid", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  Failed: { label: "Failed", cls: "bg-rose-50 text-rose-700 border-rose-200" },
  Cancelled: { label: "Cancelled", cls: "bg-slate-100 text-slate-600 border-slate-200" },
  Expired: { label: "Expired", cls: "bg-slate-100 text-slate-600 border-slate-200" },
};

export default function PaymentLinkStatusBadge({ status }: { status: GatewayPaymentStatus }) {
  const s = STYLES[status];
  return <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${s.cls}`}>{s.label}</span>;
}
