"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import AdminShell from "@/components/admin/AdminShell";
import Breadcrumb from "@/components/admin/ui/Breadcrumb";
import DateInput from "@/components/admin/ui/DateInput";
import Drawer from "@/components/admin/ui/Drawer";
import { textareaCls } from "@/components/admin/ui/Field";
import { useToast } from "@/components/admin/ui/Toast";
import { salesReportsApi } from "@/lib/adminApi";
import { CountsTable, formatDateTime, formatDay, istToday, useReportAccess } from "@/components/admin/salesReports/ReportParts";
import type { AdminTeamReview, AdminTeamReviewRow } from "@/types/admin";

export default function TlReviewPage() {
  const { ready, canEdit } = useReportAccess("SalesReports", "/admin/sales/tl-review");
  const { notify } = useToast();

  const [date, setDate] = useState(istToday);
  const [data, setData] = useState<AdminTeamReview | null>(null);
  const [loading, setLoading] = useState(false);
  const [comments, setComments] = useState("");
  const [saving, setSaving] = useState(false);
  const [viewing, setViewing] = useState<AdminTeamReviewRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await salesReportsApi.team(date);
    setLoading(false);
    if (!res.success) return notify(res.message || "Unable to load the team report", "error");
    setData(res.data);
    setComments(res.data.review?.comments ?? "");
  }, [date, notify]);

  useEffect(() => {
    if (ready) load();
  }, [ready, load]);

  const markReviewed = async () => {
    setSaving(true);
    const res = await salesReportsApi.markReviewed(date, comments);
    setSaving(false);
    if (!res.success) return notify(res.message || "Unable to mark as reviewed", "error");
    setData(res.data);
    notify(`${formatDay(date)} marked as reviewed`, "success");
  };

  if (!ready) {
    return (
      <AdminShell title="TL Review">
        <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center text-sm text-slate-500">Loading…</div>
      </AdminShell>
    );
  }

  return (
    <AdminShell title="TL Review">
      <Breadcrumb items={[{ label: "Sales", href: "/admin/sales" }, { label: "TL Review" }]} />

      <div className="flex items-start justify-between gap-3 flex-wrap mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">TL Review</h1>
          <p className="text-sm text-slate-500 mt-0.5">{formatDay(date)} · All sales persons</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-slate-700">Date</span>
          <div className="w-44">
            <DateInput value={date} onChange={(v) => v && setDate(v)} max={istToday()} />
          </div>
        </div>
      </div>

      <div className={`mb-6 ${loading ? "opacity-60" : ""}`}>
        <CountsTable
          firstColumn="Sales person"
          extraColumn="Remarks"
          rows={(data?.rows ?? []).map((r) => ({
            key: r.userId,
            label: r.name,
            ...r,
            extra: r.remarks ? (
              <button type="button" onClick={() => setViewing(r)} className="text-blue-600 font-medium hover:underline">View</button>
            ) : (
              <span className="text-xs text-slate-400">Not submitted</span>
            ),
          }))}
          totals={data?.totals}
          emptyText={loading ? "Loading…" : "No sales activity for this day."}
        />
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 mb-6">
        <label className="block">
          <span className="block font-bold text-slate-900 mb-2">TL comments</span>
          <textarea className={textareaCls} value={comments} onChange={(e) => setComments(e.target.value)} disabled={!canEdit} placeholder="Feedback for the team on today's leads" />
        </label>
        {data?.review && (
          <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5" /> Reviewed by {data.review.reviewedBy} · {formatDateTime(data.review.reviewedAt)}
          </p>
        )}
      </div>

      <div className="flex flex-col items-start gap-4">
        {canEdit && (
          <button type="button" onClick={markReviewed} disabled={saving || loading} className="rounded-lg bg-blue-600 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 shadow-sm">
            {saving ? "Saving…" : data?.review ? "Update review" : "Mark as reviewed"}
          </button>
        )}
        <Link href={`/admin/sales/marketing-review?date=${date}`} className="text-sm font-medium text-blue-600 hover:underline">
          Marketing review
        </Link>
      </div>

      <Drawer open={!!viewing} title={viewing ? `${viewing.name} — evening remarks` : ""} onClose={() => setViewing(null)} width="md">
        {viewing && (
          <div className="space-y-3">
            <p className="text-xs text-slate-500">
              {formatDay(date)}
              {viewing.submittedAt && ` · Submitted ${formatDateTime(viewing.submittedAt)}`}
            </p>
            <p className="whitespace-pre-wrap text-sm text-slate-800">{viewing.remarks}</p>
          </div>
        )}
      </Drawer>
    </AdminShell>
  );
}
