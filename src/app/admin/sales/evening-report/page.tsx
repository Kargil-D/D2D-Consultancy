"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import AdminShell from "@/components/admin/AdminShell";
import Breadcrumb from "@/components/admin/ui/Breadcrumb";
import { textareaCls } from "@/components/admin/ui/Field";
import { useToast } from "@/components/admin/ui/Toast";
import { salesReportsApi } from "@/lib/adminApi";
import { CountsTable, StatCards, formatDateTime, formatDay, useReportAccess } from "@/components/admin/salesReports/ReportParts";
import type { AdminEveningReport } from "@/types/admin";

export default function EveningReportPage() {
  const { ready } = useReportAccess("Leads", "/admin/sales/evening-report");
  const { notify } = useToast();

  const [data, setData] = useState<AdminEveningReport | null>(null);
  const [remarks, setRemarks] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    const res = await salesReportsApi.evening();
    if (!res.success) return notify(res.message || "Unable to load your report", "error");
    setData(res.data);
    setRemarks(res.data.report?.remarks ?? "");
  }, [notify]);

  useEffect(() => {
    if (ready) load();
  }, [ready, load]);

  const submit = async () => {
    if (!remarks.trim()) return notify("Add today's lead remarks before submitting", "error");
    setSubmitting(true);
    const res = await salesReportsApi.submitEvening(remarks);
    setSubmitting(false);
    if (!res.success) return notify(res.message || "Unable to submit the report", "error");
    setData(res.data);
    notify("Evening report submitted", "success");
  };

  if (!ready || !data) {
    return (
      <AdminShell title="Evening Report">
        <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center text-sm text-slate-500">Loading…</div>
      </AdminShell>
    );
  }

  return (
    <AdminShell title="Evening Report">
      <Breadcrumb items={[{ label: "Sales", href: "/admin/sales" }, { label: "My Leads Today", href: "/admin/sales/daily-update" }, { label: "Evening Report" }]} />

      <Link href="/admin/sales/daily-update" className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:underline mb-4">
        <ArrowLeft className="w-4 h-4" /> Back to my leads
      </Link>

      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Evening Report</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          {data.userName} · {formatDay(data.date)} · Auto-fetched from CRM
        </p>
      </div>

      <StatCards counts={data.totals} attendedLabel="Leads attended" />

      <div className="mb-6">
        <CountsTable
          firstColumn="Destination"
          rows={data.byGroup.map((g) => ({ key: g.group, label: g.group, ...g }))}
          totals={data.totals}
          emptyText="No leads updated today yet — update them from My Leads Today."
        />
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 mb-6">
        <label className="block">
          <span className="block font-bold text-slate-900 mb-2">
            Today&apos;s lead remarks <span className="text-rose-500">*</span>
          </span>
          <textarea
            className={textareaCls}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="Lead quality, customer feedback, follow-up plan"
          />
        </label>
        {data.report && (
          <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5" /> Submitted {formatDateTime(data.report.submittedAt)} — submitting again replaces it.
          </p>
        )}
      </div>

      <button type="button" onClick={submit} disabled={submitting} className="rounded-lg bg-blue-600 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 shadow-sm">
        {submitting ? "Submitting…" : data.report ? "Update report" : "Submit report"}
      </button>
    </AdminShell>
  );
}
