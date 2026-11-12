import type { LeadType } from "@/types/admin";

/** Display order for the Lead Type dropdown and filters. */
export const LEAD_TYPES: LeadType[] = ["Hot", "Warm", "Cold", "QuotationSent", "Won"];

export const LEAD_TYPE_LABELS: Record<LeadType, string> = {
  Hot: "Hot",
  Warm: "Warm",
  Cold: "Cold",
  QuotationSent: "Quotation Sent",
  Won: "Won",
};

const TYPE_STYLES: Record<LeadType, string> = {
  Hot: "bg-rose-50 text-rose-700 border-rose-100",
  Warm: "bg-amber-50 text-amber-700 border-amber-100",
  Cold: "bg-sky-50 text-sky-700 border-sky-100",
  QuotationSent: "bg-purple-50 text-purple-700 border-purple-100",
  Won: "bg-emerald-50 text-emerald-700 border-emerald-100",
};

/** Staff-set Lead Type label — separate from the lead's Status (see LeadStatusBadge). */
export function LeadTypeBadge({ type }: { type?: LeadType | null }) {
  if (!type) return <span className="text-slate-400">—</span>;
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${TYPE_STYLES[type]}`}>
      {LEAD_TYPE_LABELS[type]}
    </span>
  );
}
