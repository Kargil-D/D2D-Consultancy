"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import AdminShell from "@/components/admin/AdminShell";
import Breadcrumb from "@/components/admin/ui/Breadcrumb";
import DateInput from "@/components/admin/ui/DateInput";
import { useToast } from "@/components/admin/ui/Toast";
import { salesReportsApi } from "@/lib/adminApi";
import { CountsTable, formatDay, istToday, useReportAccess } from "@/components/admin/salesReports/ReportParts";
import type { AdminMarketingReview } from "@/types/admin";

function MarketingReview() {
  const { ready } = useReportAccess("SalesReports", "/admin/sales/marketing-review");
  const { notify } = useToast();
  const searchParams = useSearchParams();

  const initial = searchParams.get("date");
  const [date, setDate] = useState(() => (initial && /^\d{4}-\d{2}-\d{2}$/.test(initial) && initial <= istToday() ? initial : istToday()));
  const [data, setData] = useState<AdminMarketingReview | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await salesReportsApi.marketing(date);
    setLoading(false);
    if (!res.success) return notify(res.message || "Unable to load the marketing review", "error");
    setData(res.data);
  }, [date, notify]);

  useEffect(() => {
    if (ready) load();
  }, [ready, load]);

  if (!ready) {
    return <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center text-sm text-slate-500">Loading…</div>;
  }

  return (
    <>
      <Breadcrumb items={[{ label: "Sales", href: "/admin/sales" }, { label: "Marketing Review" }]} />

      <div className="flex items-start justify-between gap-3 flex-wrap mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Marketing Review (Day-wise)</h1>
          <p className="text-sm text-slate-500 mt-0.5">Lead quality · 7 days to {formatDay(date)}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-slate-700">Up to</span>
          <div className="w-44">
            <DateInput value={date} onChange={(v) => v && setDate(v)} max={istToday()} />
          </div>
        </div>
      </div>

      <div className={loading ? "opacity-60" : ""}>
        <h2 className="text-lg font-bold text-slate-900 mb-3">Day-wise</h2>
        <div className="mb-8">
          <CountsTable
            firstColumn="Date"
            rows={(data?.days ?? []).map((d) => ({
              key: d.date,
              label: formatDay(d.date, false),
              ...d,
              active: d.date === date,
            }))}
            emptyText={loading ? "Loading…" : "No data."}
          />
        </div>

        <h2 className="text-lg font-bold text-slate-900 mb-3">{formatDay(date, false)} by destination</h2>
        <CountsTable
          firstColumn="Destination"
          rows={(data?.byGroup ?? []).map((g) => ({ key: g.group, label: g.group, ...g }))}
          totals={data?.totals}
          emptyText={loading ? "Loading…" : "No leads were updated on this day."}
        />
      </div>
    </>
  );
}

export default function MarketingReviewPage() {
  return (
    <AdminShell title="Marketing Review">
      <Suspense>
        <MarketingReview />
      </Suspense>
    </AdminShell>
  );
}
