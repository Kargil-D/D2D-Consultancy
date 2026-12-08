"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import AdminShell from "@/components/admin/AdminShell";
import Breadcrumb from "@/components/admin/ui/Breadcrumb";
import DateInput from "@/components/admin/ui/DateInput";
import { inputCls, selectCls, textareaCls } from "@/components/admin/ui/Field";
import { useToast } from "@/components/admin/ui/Toast";
import { useAuth } from "@/contexts/AuthContext";
import { salesReportsApi } from "@/lib/adminApi";
import {
  CALL_STATUS_LABEL,
  CALL_STATUS_OPTIONS,
  SOURCE_LABEL,
  StatCards,
  formatDay,
  istToday,
  useReportAccess,
} from "@/components/admin/salesReports/ReportParts";
import type { AdminLeadDailyUpdatePayload, AdminMyLeadRow, AdminMyLeadsToday, SalesReportCounts } from "@/types/admin";

type View = "all" | "pending" | "updated";

const blankForm = (lead: AdminMyLeadRow): AdminLeadDailyUpdatePayload => {
  const u = lead.update;
  return {
    callStatus: u?.callStatus ?? "",
    quality: u?.quality ?? "",
    quotationSent: u?.quotationSent ?? false,
    // Pre-fill the travel month from the lead's own travel date until one is saved.
    travelMonth: u?.travelMonth ?? (lead.travelDate ? lead.travelDate.slice(0, 7) : ""),
    budgetPerPerson: u?.budgetPerPerson != null ? String(u.budgetPerPerson) : "",
    nextFollowUpDate: u?.nextFollowUpDate ?? "",
    remarks: u?.remarks ?? "",
  };
};

function countsOf(leads: AdminMyLeadRow[]): SalesReportCounts {
  const c = { attended: 0, hot: 0, warm: 0, cold: 0, quotationSent: 0 };
  for (const l of leads) {
    if (!l.update) continue;
    c.attended += 1;
    if (l.update.quality === "Hot") c.hot += 1;
    else if (l.update.quality === "Warm") c.warm += 1;
    else c.cold += 1;
    if (l.update.quotationSent) c.quotationSent += 1;
  }
  return c;
}

export default function DailyLeadUpdatePage() {
  const { ready, canEdit } = useReportAccess("Leads", "/admin/sales/daily-update");
  const { user } = useAuth();
  const { notify } = useToast();

  const [data, setData] = useState<AdminMyLeadsToday | null>(null);
  const [loading, setLoading] = useState(true);
  const [group, setGroup] = useState<string>("");
  const [view, setView] = useState<View>("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState<AdminLeadDailyUpdatePayload | null>(null);
  const [saving, setSaving] = useState(false);

  const select = useCallback((lead: AdminMyLeadRow | null) => {
    setSelectedId(lead?.id ?? null);
    setForm(lead ? blankForm(lead) : null);
  }, []);

  // Initial load — opens the first lead still waiting for today's update.
  const load = useCallback(async () => {
    setLoading(true);
    const res = await salesReportsApi.myLeads();
    setLoading(false);
    if (!res.success) return notify(res.message || "Unable to load your leads", "error");
    setData(res.data);
    select(res.data.leads.find((l) => !l.update) ?? res.data.leads[0] ?? null);
  }, [notify, select]);

  useEffect(() => {
    if (ready) load();
  }, [ready, load]);

  const leads = useMemo(() => data?.leads ?? [], [data]);
  const groups = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of leads) m.set(l.group, (m.get(l.group) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [leads]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      if (group && l.group !== group) return false;
      if (view === "pending" && l.update) return false;
      if (view === "updated" && !l.update) return false;
      if (q && !`${l.code} ${l.customerName} ${l.mobile}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [leads, group, view, search]);

  const selected = leads.find((l) => l.id === selectedId) ?? null;
  const pendingCount = leads.filter((l) => !l.update).length;

  const set = <K extends keyof AdminLeadDailyUpdatePayload>(key: K, value: AdminLeadDailyUpdatePayload[K]) =>
    setForm((f) => (f ? { ...f, [key]: value } : f));

  const save = async () => {
    if (!selected || !form) return;
    if (!form.callStatus) return notify("Choose a call status", "error");
    if (!form.quality) return notify("Choose the lead quality", "error");
    if (!form.remarks.trim()) return notify("Remarks are required", "error");

    setSaving(true);
    const res = await salesReportsApi.saveLeadUpdate(selected.id, form);
    setSaving(false);
    if (!res.success) return notify(res.message || "Unable to save the update", "error");
    notify(`${selected.code} updated`, "success");

    // Move on to the next lead in the current list that still needs an update (wrapping round).
    const idx = visible.findIndex((l) => l.id === selected.id);
    const ordered = [...visible.slice(idx + 1), ...visible.slice(0, Math.max(idx, 0))];
    const next = ordered.find((l) => !l.update) ?? null;

    const fresh = await salesReportsApi.myLeads();
    if (fresh.success) setData(fresh.data);
    const nextRow = next && fresh.success ? fresh.data.leads.find((l) => l.id === next.id) ?? null : null;
    if (nextRow) select(nextRow);
    else {
      const same = fresh.success ? fresh.data.leads.find((l) => l.id === selected.id) ?? null : null;
      select(same);
      if (!next) notify("All leads in this list are updated for today", "info");
    }
  };

  if (!ready) {
    return (
      <AdminShell title="My Leads Today">
        <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center text-sm text-slate-500">Loading…</div>
      </AdminShell>
    );
  }

  const today = data?.date ?? istToday();
  const chip = (active: boolean) =>
    `rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
      active ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
    }`;
  const th = "px-4 py-3 text-left text-xs font-semibold text-slate-500 whitespace-nowrap";
  const td = "px-4 py-3 text-sm text-slate-700 whitespace-nowrap";

  return (
    <AdminShell title="My Leads Today">
      <Breadcrumb items={[{ label: "Sales", href: "/admin/sales" }, { label: "My Leads Today" }]} />

      <div className="flex items-start justify-between gap-3 flex-wrap mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Leads Today</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {user?.name ?? ""} · {formatDay(today)}
          </p>
        </div>
        <Link href="/admin/sales/evening-report" className="inline-flex items-center px-5 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 shadow-sm">
          Evening report
        </Link>
      </div>

      <StatCards counts={countsOf(leads)} attendedLabel="Updated in CRM today" />

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <button type="button" className={chip(group === "")} onClick={() => setGroup("")}>
          All {leads.length}
        </button>
        {groups.map(([g, n]) => (
          <button key={g} type="button" className={chip(group === g)} onClick={() => setGroup(g)}>
            {g} {n}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-6 items-start">
        <div className="rounded-2xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input className={`${inputCls} pl-9`} placeholder="Search lead ID, name, mobile…" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <select className={`${selectCls} sm:w-48`} value={view} onChange={(e) => setView(e.target.value as View)}>
              <option value="all">All leads</option>
              <option value="pending">Pending today ({pendingCount})</option>
              <option value="updated">Updated today ({leads.length - pendingCount})</option>
            </select>
          </div>
          <div className="overflow-x-auto max-h-[560px] overflow-y-auto">
            <table className="w-full">
              <thead className="sticky top-0 bg-white border-b border-slate-100">
                <tr>
                  <th className={th}>Lead</th>
                  <th className={th}>Destination</th>
                  <th className={th}>Source</th>
                  <th className={th}>Call status</th>
                  <th className={th}>Quality</th>
                  <th className={th}>Quotation</th>
                </tr>
              </thead>
              <tbody>
                {loading && leads.length === 0 && (
                  <tr><td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-400">Loading…</td></tr>
                )}
                {!loading && visible.length === 0 && (
                  <tr><td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-400">No leads here.</td></tr>
                )}
                {visible.map((l) => (
                  <tr
                    key={l.id}
                    onClick={() => select(l)}
                    className={`border-b border-slate-50 cursor-pointer ${l.id === selectedId ? "bg-blue-50/70" : "hover:bg-slate-50"}`}
                  >
                    <td className={td}>
                      <p className="font-semibold text-slate-900">{l.customerName}</p>
                      <p className="font-mono text-xs text-slate-500">{l.code}</p>
                    </td>
                    <td className={td}>{l.destinationName}</td>
                    <td className={td}>{SOURCE_LABEL[l.source]}</td>
                    <td className={td}>{l.update ? CALL_STATUS_LABEL[l.update.callStatus] : <span className="text-amber-600 text-xs font-semibold">Pending</span>}</td>
                    <td className={td}>{l.update?.quality ?? "—"}</td>
                    <td className={td}>{l.update?.quotationSent ? "Sent" : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="px-4 py-2.5 text-xs text-slate-500 border-t border-slate-100">
            Showing {visible.length} of {leads.length}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 xl:sticky xl:top-4">
          {!selected || !form ? (
            <p className="text-sm text-slate-400 text-center py-10">Select a lead to update.</p>
          ) : (
            <div className="space-y-4">
              <div>
                <h3 className="font-bold text-slate-900">Review: {selected.customerName}</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  <Link href={`/admin/leads/${selected.id}`} className="font-mono text-blue-600 hover:underline">{selected.code}</Link>
                  {" · "}{selected.mobile} · {selected.destinationName}
                </p>
              </div>

              <label className="block">
                <span className="block text-sm font-medium text-slate-700 mb-1">Call status <span className="text-rose-500">*</span></span>
                <select className={selectCls} value={form.callStatus} onChange={(e) => set("callStatus", e.target.value as AdminLeadDailyUpdatePayload["callStatus"])} disabled={!canEdit}>
                  <option value="">Select</option>
                  {CALL_STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </label>

              <label className="block">
                <span className="block text-sm font-medium text-slate-700 mb-1">Lead quality <span className="text-rose-500">*</span></span>
                <select className={selectCls} value={form.quality} onChange={(e) => set("quality", e.target.value as AdminLeadDailyUpdatePayload["quality"])} disabled={!canEdit}>
                  <option value="">Select</option>
                  <option value="Hot">Hot</option>
                  <option value="Warm">Warm</option>
                  <option value="Cold">Cold</option>
                </select>
              </label>

              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" className="w-4 h-4 rounded border-slate-300" checked={form.quotationSent} onChange={(e) => set("quotationSent", e.target.checked)} disabled={!canEdit} />
                Quotation sent
              </label>

              <label className="block">
                <span className="block text-sm font-medium text-slate-700 mb-1">Travel month</span>
                <input type="month" className={inputCls} value={form.travelMonth} onChange={(e) => set("travelMonth", e.target.value)} disabled={!canEdit} />
              </label>

              <label className="block">
                <span className="block text-sm font-medium text-slate-700 mb-1">Budget per person (₹)</span>
                <input type="number" min={0} inputMode="numeric" className={inputCls} placeholder="Enter amount" value={form.budgetPerPerson} onChange={(e) => set("budgetPerPerson", e.target.value)} disabled={!canEdit} />
              </label>

              <div>
                <span className="block text-sm font-medium text-slate-700 mb-1">Next follow-up date</span>
                <DateInput value={form.nextFollowUpDate} onChange={(v) => set("nextFollowUpDate", v)} min={today} disabled={!canEdit} />
              </div>

              <label className="block">
                <span className="block text-sm font-medium text-slate-700 mb-1">Remarks <span className="text-rose-500">*</span></span>
                <textarea className={textareaCls} value={form.remarks} onChange={(e) => set("remarks", e.target.value)} placeholder="What happened on the call?" disabled={!canEdit} />
              </label>

              {canEdit ? (
                <button type="button" onClick={save} disabled={saving} className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
                  {saving ? "Saving…" : "Save & next lead"}
                </button>
              ) : (
                <p className="text-xs text-slate-500">Your role can view leads but not edit them.</p>
              )}
              {selected.update && (
                <p className="text-xs text-slate-400 text-center">Updated today — saving again replaces today&apos;s update.</p>
              )}
            </div>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
