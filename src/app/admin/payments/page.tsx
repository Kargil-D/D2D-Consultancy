"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Eye, RefreshCw } from "lucide-react";
import AdminShell from "@/components/admin/AdminShell";
import Breadcrumb from "@/components/admin/ui/Breadcrumb";
import DataTable, { type Column } from "@/components/admin/ui/DataTable";
import Pagination from "@/components/admin/ui/Pagination";
import { selectCls } from "@/components/admin/ui/Field";
import { useToast } from "@/components/admin/ui/Toast";
import PaymentLinkDrawer from "@/components/admin/payments/PaymentLinkDrawer";
import PaymentLinkReadyDrawer from "@/components/admin/payments/PaymentLinkReadyDrawer";
import PaymentLinkStatusBadge from "@/components/admin/payments/PaymentLinkStatusBadge";
import { paymentLinksApi } from "@/lib/adminApi";
import { useAuth } from "@/contexts/AuthContext";
import { canViewModule, type PermissionMap } from "@/lib/adminModules";
import type { AdminPaymentLink, GatewayPaymentStatus, PaymentLinkSummary } from "@/types/admin";

const PAGE_SIZE = 10;
const formatINR = (v: number) => `₹${new Intl.NumberFormat("en-IN").format(v)}`;
const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });

const STATUS_FILTERS: { value: GatewayPaymentStatus | ""; label: string }[] = [
  { value: "", label: "All statuses" },
  { value: "Pending", label: "Awaiting payment" },
  { value: "Success", label: "Paid" },
  { value: "Failed", label: "Failed" },
  { value: "Expired", label: "Expired" },
  { value: "Cancelled", label: "Cancelled" },
];

export default function PaymentsPage() {
  const { user, loading: authLoading, isAuthenticated } = useAuth();
  const router = useRouter();
  const { notify } = useToast();

  // Lives under Sales, but Bookings staff raise links too — either permission opens it (matches the API).
  const permissions = user?.permissions as PermissionMap | undefined;
  const isAdmin = !!user?.roles.includes("admin");
  const canAccess = isAdmin || canViewModule(permissions, "Leads") || canViewModule(permissions, "Bookings");

  const [rows, setRows] = useState<AdminPaymentLink[]>([]);
  const [summary, setSummary] = useState<PaymentLinkSummary | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<GatewayPaymentStatus | "">("");
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<AdminPaymentLink | null>(null);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) router.replace(`/admin/login?redirect=${encodeURIComponent("/admin/payments")}`);
    else if (!canAccess) router.replace("/admin");
  }, [authLoading, isAuthenticated, canAccess, router]);

  const reload = useCallback(async () => {
    setLoading(true);
    const res = await paymentLinksApi.list({ search, status, page, pageSize: PAGE_SIZE });
    setLoading(false);
    if (!res.success) return notify(res.message || "Unable to load payment links", "error");
    setRows(res.data.items);
    setTotal(res.data.total);
    setSummary(res.data.summary);
  }, [search, status, page, notify]);

  useEffect(() => {
    if (isAuthenticated && canAccess) reload();
  }, [reload, isAuthenticated, canAccess]);

  const onCreated = (link: AdminPaymentLink, emailError: string | null) => {
    setCreating(false);
    setViewing(link);
    if (emailError) notify(emailError, "error");
    else notify("Payment link created", "success");
    reload();
  };

  const onChanged = (link: AdminPaymentLink) => {
    setViewing((v) => (v && v.id === link.id ? link : v));
    reload();
  };

  const checkStatus = async (row: AdminPaymentLink) => {
    setRefreshingId(row.id);
    const res = await paymentLinksApi.refresh(row.id);
    setRefreshingId(null);
    if (!res.success || !res.data) return notify(res.message || "Unable to check status", "error");
    notify(`${row.orderId}: ${res.data.status}`, "success");
    reload();
  };

  const columns: Column<AdminPaymentLink>[] = [
    { key: "orderId", label: "Order ID", render: (r) => <span className="font-mono text-xs font-semibold text-slate-900">{r.orderId}</span> },
    {
      key: "customer",
      label: "Customer",
      render: (r) => (
        <div>
          <p className="font-medium text-slate-800">{r.customerName}</p>
          <p className="text-xs text-slate-500">{r.customerPhone}</p>
        </div>
      ),
    },
    {
      key: "booking",
      label: "Booking",
      render: (r) =>
        r.bookingCode ? (
          <a href={`/admin/bookings/${r.bookingId}`} className="text-blue-600 hover:underline">
            {r.bookingCode}
            {r.bookingDestination && <span className="text-slate-500"> · {r.bookingDestination}</span>}
          </a>
        ) : (
          <span className="text-slate-400">Ad-hoc</span>
        ),
    },
    { key: "amount", label: "Amount", className: "text-right", render: (r) => <span className="font-semibold">{formatINR(r.amount)}</span> },
    { key: "status", label: "Status", render: (r) => <PaymentLinkStatusBadge status={r.status} /> },
    {
      key: "when",
      label: "Paid / Expires",
      render: (r) => (
        <span className="text-xs text-slate-500">
          {r.status === "Success" ? `Paid ${formatDateTime(r.updatedDate)}` : r.expiresAt ? `${r.status === "Pending" ? "Expires" : "Expired"} ${formatDateTime(r.expiresAt)}` : "—"}
        </span>
      ),
    },
    { key: "createdBy", label: "Created by", render: (r) => <span className="text-xs text-slate-600">{r.createdByName ?? "—"}</span> },
    {
      key: "actions",
      label: "Actions",
      className: "text-right",
      render: (r) => (
        <div className="flex items-center justify-end gap-1">
          {(r.status === "Pending" || r.status === "Expired" || r.status === "Failed") && (
            <button onClick={() => checkStatus(r)} disabled={refreshingId === r.id} className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-50" title="Check status with gateway" aria-label="Check status with gateway">
              <RefreshCw className={`w-4 h-4 ${refreshingId === r.id ? "animate-spin" : ""}`} />
            </button>
          )}
          <button onClick={() => setViewing(r)} className="p-2 rounded-lg text-slate-600 hover:bg-slate-100" title="View link" aria-label="View link">
            <Eye className="w-4 h-4" />
          </button>
        </div>
      ),
    },
  ];

  if (authLoading || !isAuthenticated || !canAccess) {
    return (
      <AdminShell title="Payments">
        <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center text-sm text-slate-500">Loading…</div>
      </AdminShell>
    );
  }

  return (
    <AdminShell title="Payments">
      <Breadcrumb items={[{ label: "Sales", href: "/admin/sales" }, { label: "Payments" }]} />
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Payments</h1>
          <p className="text-sm text-slate-500 mt-0.5">Create secure online payment links (UPI, card, net banking) and track what&apos;s been paid.</p>
        </div>
        <button onClick={() => setCreating(true)} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 shadow-sm">
          <Plus className="w-4 h-4" /> New payment link
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <SummaryCard label="Collected this month" value={summary ? formatINR(summary.collectedThisMonth) : "—"} sub={summary ? `${summary.collectedThisMonthCount} payment${summary.collectedThisMonthCount === 1 ? "" : "s"}` : ""} tone="text-emerald-600" />
        <SummaryCard label="Awaiting payment" value={summary ? formatINR(summary.awaitingAmount) : "—"} sub={summary ? `${summary.awaitingCount} open link${summary.awaitingCount === 1 ? "" : "s"}` : ""} tone="text-amber-600" />
        <SummaryCard label="Expired / failed / cancelled" value={summary ? String(summary.unpaidCount) : "—"} sub="links not paid" tone="text-slate-700" />
      </div>

      <DataTable<AdminPaymentLink>
        columns={columns}
        rows={rows}
        loading={loading}
        rowKey={(r) => r.id}
        search={search}
        onSearchChange={(v) => {
          setPage(1);
          setSearch(v);
        }}
        searchPlaceholder="Search order ID, customer, phone, email…"
        emptyText="No payment links yet."
        toolbar={
          <select
            className={`${selectCls} sm:w-48`}
            value={status}
            onChange={(e) => {
              setPage(1);
              setStatus(e.target.value as GatewayPaymentStatus | "");
            }}
          >
            {STATUS_FILTERS.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
        }
      />
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} />

      <PaymentLinkDrawer open={creating} onClose={() => setCreating(false)} onCreated={onCreated} />
      <PaymentLinkReadyDrawer link={viewing} onClose={() => setViewing(null)} onChanged={onChanged} />
    </AdminShell>
  );
}

function SummaryCard({ label, value, sub, tone }: { label: string; value: string; sub: string; tone: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${tone}`}>{value}</p>
      <p className="mt-0.5 text-xs text-slate-400">{sub}</p>
    </div>
  );
}
