"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Edit, Lock, Trash2, X } from "lucide-react";
import LockedQuotationNotice from "@/components/admin/quotation/LockedQuotationNotice";
import AdminShell from "@/components/admin/AdminShell";
import Breadcrumb from "@/components/admin/ui/Breadcrumb";
import DataTable, { type Column } from "@/components/admin/ui/DataTable";
import Pagination from "@/components/admin/ui/Pagination";
import ConfirmModal from "@/components/admin/ui/ConfirmModal";
import { useToast } from "@/components/admin/ui/Toast";
import { useAuth } from "@/contexts/AuthContext";
import { quotationsApi, salesUsersApi } from "@/lib/adminApi";
import { trackingCode } from "@/lib/idCodes";
import type { AdminQuotationSummary, AdminSalesUser, QuotationStatus } from "@/types/admin";

const PAGE_SIZE = 10;
const STATUSES: QuotationStatus[] = ["Draft", "Sent", "Accepted", "Rejected", "Expired"];
const formatINR = (v: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", currencyDisplay: "code", maximumFractionDigits: 0 }).format(v);

export default function QuotationsAdminPage() {
  const { notify } = useToast();
  const { user } = useAuth();
  const isAdmin = user?.roles.includes("admin") ?? false;
  const [rows, setRows] = useState<AdminQuotationSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [salesExecutiveId, setSalesExecutiveId] = useState("");
  const [salesUsers, setSalesUsers] = useState<AdminSalesUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [confirm, setConfirm] = useState<{ open: boolean; id: string | null }>({ open: false, id: null });
  const [deleting, setDeleting] = useState(false);
  const [lockedRow, setLockedRow] = useState<AdminQuotationSummary | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    salesUsersApi.list().then((res) => {
      if (res.success) setSalesUsers(res.data);
    });
  }, [isAdmin]);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      // Summary view: table-sized rows without the quotation content JSON columns.
      const res = await quotationsApi.listSummaries({ search, status, salesExecutiveId, page, pageSize: PAGE_SIZE });
      if (res.success) {
        setRows(res.data.items);
        setTotal(res.data.total);
      } else {
        notify(res.message || "Unable to load quotations", "error");
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : "Unable to load quotations", "error");
    } finally {
      setLoading(false);
    }
  }, [search, status, salesExecutiveId, page, notify]);

  useEffect(() => {
    reload();
  }, [reload]);

  const remove = async () => {
    if (!confirm.id || deleting) return;
    setDeleting(true);
    try {
      const res = await quotationsApi.remove(confirm.id);
      if (!res.success) {
        notify(res.message || "Unable to delete quotation", "error");
        return;
      }
      notify("Quotation deleted", "success");
      setConfirm({ open: false, id: null });
      await reload();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Unable to delete quotation", "error");
    } finally {
      setDeleting(false);
    }
  };

  const columns: Column<AdminQuotationSummary>[] = [
    {
      key: "seq",
      label: "Quote ID",
      render: (r) => <span className="font-mono text-xs font-semibold text-slate-700">{r.lead ? trackingCode(r.lead.seq) : "—"}</span>,
    },
    {
      key: "customer",
      label: "Customer",
      render: (r) => (
        <div>
          <div className="text-sm font-semibold text-slate-900">{r.lead?.customerName ?? "—"}</div>
          <div className="text-xs text-slate-500">{r.lead?.mobile}</div>
        </div>
      ),
    },
    {
      key: "destination",
      label: "Destination",
      render: (r) => {
        const names = r.destinations?.map((d) => d.destination?.name).filter(Boolean) ?? [];
        return names.length > 0 ? names.join(", ") : r.destination?.name ?? "—";
      },
    },
    {
      key: "sellingPrice",
      label: "Selling Price",
      render: (r) => {
        const totalCost = r.items.reduce((sum, i) => sum + i.qty * i.cost, 0);
        const preGstSubtotal = totalCost + Math.round(totalCost * (r.marginPercent / 100));
        const sellingPrice = preGstSubtotal + Math.round(preGstSubtotal * (r.gstPercent / 100));
        return <span className="font-semibold text-slate-900">{formatINR(sellingPrice)}</span>;
      },
    },
    {
      key: "status",
      label: "Status",
      render: (r) => (
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
            {r.status}
          </span>
          {r.isLocked && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200" title="Locked by Admin">
              <Lock className="w-3 h-3" /> Locked
            </span>
          )}
        </div>
      ),
    },
    {
      key: "actions",
      label: "Actions",
      className: "text-right",
      render: (r) => {
        // Locked quotations can't be opened by employees — the button explains and offers an unlock request.
        if (r.isLocked && !isAdmin) {
          return (
            <div className="flex items-center justify-end gap-1">
              <button
                type="button"
                onClick={() => setLockedRow(r)}
                className="p-2 rounded-lg text-amber-600 hover:bg-amber-50"
                aria-label="Locked — request unlock"
                title="Locked by Admin — request unlock"
              >
                <Lock className="w-4 h-4" />
              </button>
            </div>
          );
        }
        return (
          <div className="flex items-center justify-end gap-1">
            <Link href={`/admin/quotations/${r.id}/edit`} className="p-2 rounded-lg text-slate-600 hover:bg-slate-100" aria-label="Edit">
              <Edit className="w-4 h-4" />
            </Link>
            <button
              onClick={() => setConfirm({ open: true, id: r.id })}
              disabled={deleting}
              className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 disabled:opacity-50 disabled:cursor-not-allowed"
              aria-label="Delete"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        );
      },
    },
  ];

  return (
    <AdminShell title="Quotations">
      <Breadcrumb items={[{ label: "Sales", href: "/admin/sales" }, { label: "Quotations" }]} />
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Quotations</h1>
          <p className="text-sm text-slate-500 mt-0.5">All quotations raised across every lead.</p>
        </div>
        <Link
          href="/admin/leads"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 shadow-sm"
        >
          Create from a Lead
        </Link>
      </div>

      <DataTable<AdminQuotationSummary>
        columns={columns}
        rows={rows}
        loading={loading}
        rowKey={(r) => r.id}
        search={search}
        onSearchChange={(v) => {
          setPage(1);
          setSearch(v);
        }}
        searchPlaceholder="Search by customer name, mobile, Tracking ID…"
        toolbar={
          <div className="flex items-center gap-2">
            <select
              value={status}
              onChange={(e) => {
                setPage(1);
                setStatus(e.target.value);
              }}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
            >
              <option value="">All statuses</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            {isAdmin && (
              <select
                value={salesExecutiveId}
                onChange={(e) => {
                  setPage(1);
                  setSalesExecutiveId(e.target.value);
                }}
                className="px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
              >
                <option value="">All sales executives</option>
                {salesUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.firstName} {u.lastName}
                  </option>
                ))}
              </select>
            )}
          </div>
        }
      />
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} />

      <ConfirmModal
        open={confirm.open}
        title="Delete quotation?"
        message="This will permanently remove this quotation. Any booking already converted from it will keep its own record."
        confirmText="Delete"
        loading={deleting}
        onCancel={() => setConfirm({ open: false, id: null })}
        onConfirm={remove}
      />

      {lockedRow && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" onClick={() => setLockedRow(null)}>
          <div className="relative w-full max-w-md rounded-2xl bg-white shadow-2xl border border-slate-200 p-5" onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={() => setLockedRow(null)} className="absolute top-3 right-3 text-slate-400 hover:text-slate-600" aria-label="Close">
              <X className="w-4 h-4" />
            </button>
            <div className="text-xs font-mono font-semibold text-slate-500 text-center">
              {lockedRow.lead ? trackingCode(lockedRow.lead.seq) : ""} · {lockedRow.lead?.customerName ?? ""}
            </div>
            <LockedQuotationNotice quotationId={lockedRow.id} alreadyRequested={!!lockedRow.unlockRequestedAt} compact />
          </div>
        </div>
      )}
    </AdminShell>
  );
}
