"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { canViewModule, type PermissionMap } from "@/lib/adminModules";
import type { AdminModule, LeadCallStatus, LeadSource, SalesReportCounts } from "@/types/admin";

export const CALL_STATUS_OPTIONS: { value: LeadCallStatus; label: string }[] = [
  { value: "Quoted", label: "Quoted" },
  { value: "FollowUp", label: "Follow-up" },
  { value: "NotReachable", label: "Not reachable" },
  { value: "Converted", label: "Converted" },
  { value: "NotInterested", label: "Not interested" },
];
export const CALL_STATUS_LABEL = Object.fromEntries(CALL_STATUS_OPTIONS.map((o) => [o.value, o.label])) as Record<LeadCallStatus, string>;

export const SOURCE_LABEL: Record<LeadSource, string> = {
  Website: "Website",
  MetaAds: "Meta Ads",
  GoogleAds: "Google Ads",
  SEO: "SEO",
  WhatsApp: "WhatsApp",
  Referral: "Referral",
  Manual: "Manual",
};

/** "2026-11-26" → "26 Nov 2026" (or "26 Nov" with withYear=false). */
export function formatDay(day: string, withYear = true): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
}

/** Today's India-time day (yyyy-mm-dd) — matches the server's notion of "today" for these reports. */
export function istToday(): string {
  return new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * Page guard for the report screens: redirects logged-out visitors to login and anyone without
 * the module to /admin. Returns whether the page may render (Admin always can).
 */
export function useReportAccess(module: AdminModule, path: string) {
  const { user, loading, isAuthenticated } = useAuth();
  const router = useRouter();
  const isAdmin = !!user?.roles.includes("admin");
  const permissions = user?.permissions as PermissionMap | undefined;
  const allowed = isAdmin || canViewModule(permissions, module);
  const canEdit = isAdmin || !!permissions?.[module]?.canEdit;

  useEffect(() => {
    if (loading) return;
    if (!isAuthenticated) router.replace(`/admin/login?redirect=${encodeURIComponent(path)}`);
    else if (!allowed) router.replace("/admin");
  }, [loading, isAuthenticated, allowed, router, path]);

  return { ready: !loading && isAuthenticated && allowed, canEdit, isAdmin };
}

export function StatCards({ counts, attendedLabel }: { counts: SalesReportCounts; attendedLabel: string }) {
  const cards = [
    { label: attendedLabel, value: counts.attended, tone: "text-slate-900" },
    { label: "Hot", value: counts.hot, tone: "text-rose-600" },
    { label: "Warm", value: counts.warm, tone: "text-amber-600" },
    { label: "Cold", value: counts.cold, tone: "text-sky-600" },
    { label: "Quotation sent", value: counts.quotationSent, tone: "text-emerald-600" },
  ];
  return (
    <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
      {cards.map((c) => (
        <div key={c.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-500">{c.label}</p>
          <p className={`mt-1 text-3xl font-bold ${c.tone}`}>{c.value}</p>
        </div>
      ))}
    </div>
  );
}

interface CountsTableRow extends SalesReportCounts {
  key: string;
  label: React.ReactNode;
  extra?: React.ReactNode;
  onClick?: () => void;
  active?: boolean;
}

/** The Leads attended / Hot / Warm / Cold / Quotation sent table every report screen uses. */
export function CountsTable({
  firstColumn,
  rows,
  totals,
  extraColumn,
  emptyText,
}: {
  firstColumn: string;
  rows: CountsTableRow[];
  totals?: SalesReportCounts;
  extraColumn?: string;
  emptyText: string;
}) {
  const th = "px-4 py-3 text-left text-xs font-semibold text-slate-500";
  const td = "px-4 py-3 text-sm text-slate-700";
  return (
    <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
      <table className="w-full min-w-[640px]">
        <thead className="border-b border-slate-100">
          <tr>
            <th className={th}>{firstColumn}</th>
            <th className={th}>Leads attended</th>
            <th className={th}>Hot</th>
            <th className={th}>Warm</th>
            <th className={th}>Cold</th>
            <th className={th}>Quotation sent</th>
            {extraColumn && <th className={th}>{extraColumn}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={extraColumn ? 7 : 6} className="px-4 py-8 text-center text-sm text-slate-400">{emptyText}</td>
            </tr>
          )}
          {rows.map((r) => (
            <tr
              key={r.key}
              onClick={r.onClick}
              className={`border-b border-slate-50 ${r.onClick ? "cursor-pointer hover:bg-slate-50" : ""} ${r.active ? "bg-blue-50/60" : ""}`}
            >
              <td className={`${td} font-medium text-slate-900`}>{r.label}</td>
              <td className={td}>{r.attended}</td>
              <td className={td}>{r.hot}</td>
              <td className={td}>{r.warm}</td>
              <td className={td}>{r.cold}</td>
              <td className={td}>{r.quotationSent}</td>
              {extraColumn && <td className={td}>{r.extra}</td>}
            </tr>
          ))}
          {totals && rows.length > 0 && (
            <tr className="font-bold">
              <td className={`${td} font-bold text-slate-900`}>Total</td>
              <td className={`${td} font-bold text-slate-900`}>{totals.attended}</td>
              <td className={`${td} font-bold text-slate-900`}>{totals.hot}</td>
              <td className={`${td} font-bold text-slate-900`}>{totals.warm}</td>
              <td className={`${td} font-bold text-slate-900`}>{totals.cold}</td>
              <td className={`${td} font-bold text-slate-900`}>{totals.quotationSent}</td>
              {extraColumn && <td className={td} />}
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
