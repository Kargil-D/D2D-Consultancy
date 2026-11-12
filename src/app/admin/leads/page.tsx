"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Edit, Eye, Trash2, X } from "lucide-react";
import AdminShell from "@/components/admin/AdminShell";
import SheetSyncButtons from "@/components/admin/SheetSyncButtons";
import Breadcrumb from "@/components/admin/ui/Breadcrumb";
import DataTable, { type Column } from "@/components/admin/ui/DataTable";
import Pagination from "@/components/admin/ui/Pagination";
import ConfirmModal from "@/components/admin/ui/ConfirmModal";
import { useToast } from "@/components/admin/ui/Toast";
import { LeadStatusBadge } from "@/components/admin/lead/LeadStatusBadge";
import { LEAD_TYPES, LEAD_TYPE_LABELS, LeadTypeBadge } from "@/components/admin/lead/LeadTypeBadge";
import DateRangeFilter, { EMPTY_DATE_RANGE, resolveDateRange, type DateRangeValue } from "@/components/admin/ui/DateRangeFilter";
import { useAuth } from "@/contexts/AuthContext";
import { destinationsApi, leadsApi, salesUsersApi } from "@/lib/adminApi";
import { trackingCode } from "@/lib/idCodes";
import type { AdminLead, AdminOption, AdminSalesUser, LeadSource, LeadStatus } from "@/types/admin";

const PAGE_SIZE = 10;

const SOURCES: LeadSource[] = ["Website", "MetaAds", "GoogleAds", "SEO", "WhatsApp", "Referral", "Manual"];
const STATUSES: LeadStatus[] = ["New", "Contacted", "FollowUp", "QuotationSent", "PaymentPending", "Won", "Lost"];

export default function LeadsAdminPage() {
  const { notify } = useToast();
  const { user } = useAuth();
  const isAdmin = user?.roles.includes("admin") ?? false;
  const [rows, setRows] = useState<AdminLead[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [source, setSource] = useState("");
  const [status, setStatus] = useState("");
  const [assignedToId, setAssignedToId] = useState("");
  const [destinationId, setDestinationId] = useState("");
  const [leadType, setLeadType] = useState("");
  const [created, setCreated] = useState<DateRangeValue>(EMPTY_DATE_RANGE);
  const [travel, setTravel] = useState<DateRangeValue>(EMPTY_DATE_RANGE);
  const [destinations, setDestinations] = useState<AdminOption[]>([]);
  const [salesUsers, setSalesUsers] = useState<AdminSalesUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [confirm, setConfirm] = useState<{ open: boolean; id: string | null }>({ open: false, id: null });
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    salesUsersApi.list().then((res) => {
      if (res.success) setSalesUsers(res.data);
    });
    destinationsApi.options().then((res) => {
      if (res.success) setDestinations(res.data);
    });
  }, []);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const createdRange = resolveDateRange(created);
      const travelRange = resolveDateRange(travel);
      const res = await leadsApi.list({
        search,
        page,
        pageSize: PAGE_SIZE,
        filter: {
          source,
          status,
          assignedToId,
          destinationId,
          leadType,
          createdFrom: createdRange.from,
          createdTo: createdRange.to,
          travelFrom: travelRange.from,
          travelTo: travelRange.to,
        },
      });
      if (res.success) {
        setRows(res.data.items);
        setTotal(res.data.total);
      } else {
        notify(res.message || "Unable to load leads", "error");
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : "Unable to load leads", "error");
    } finally {
      setLoading(false);
    }
  }, [search, page, source, status, assignedToId, destinationId, leadType, created, travel, notify]);

  /** Any filter change goes back to page 1, so results never land on an out-of-range page. */
  const withPageReset = <T,>(setter: (v: T) => void) => (v: T) => {
    setPage(1);
    setter(v);
  };
  const hasFilters = !!(search || source || status || assignedToId || destinationId || leadType || created.preset || travel.preset);
  const clearFilters = () => {
    setPage(1);
    setSearch("");
    setSource("");
    setStatus("");
    setAssignedToId("");
    setDestinationId("");
    setLeadType("");
    setCreated(EMPTY_DATE_RANGE);
    setTravel(EMPTY_DATE_RANGE);
  };

  useEffect(() => {
    reload();
  }, [reload]);

  const remove = async () => {
    if (!confirm.id || deleting) return;
    setDeleting(true);
    try {
      const res = await leadsApi.remove(confirm.id);
      if (!res.success) {
        notify(res.message || "Unable to delete lead", "error");
        return;
      }
      notify("Lead deleted", "success");
      setConfirm({ open: false, id: null });
      await reload();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Unable to delete lead", "error");
    } finally {
      setDeleting(false);
    }
  };

  const columns: Column<AdminLead>[] = [
    {
      key: "seq",
      label: "Lead ID",
      render: (r) => <span className="font-mono text-xs font-semibold text-slate-700">{trackingCode(r.seq)}</span>,
    },
    {
      key: "customerName",
      label: "Customer",
      render: (r) => (
        <div>
          <div className="text-sm font-semibold text-slate-900">{r.customerName}</div>
          <div className="text-xs text-slate-500">{r.mobile}</div>
        </div>
      ),
    },
    { key: "destination", label: "Destination", render: (r) => r.destination?.name ?? "—" },
    {
      key: "travelDate",
      label: "Travel Date",
      render: (r) => (r.travelDate ? new Date(r.travelDate).toLocaleDateString("en-IN") : "—"),
    },
    {
      key: "source",
      label: "Source",
      render: (r) => (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
          {r.source}
        </span>
      ),
    },
    {
      key: "assignedTo",
      label: "Assigned",
      render: (r) => (r.assignedTo ? `${r.assignedTo.firstName} ${r.assignedTo.lastName}` : "—"),
    },
    {
      key: "createdDate",
      label: "Created",
      render: (r) =>
        new Date(r.createdDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }),
    },
    { key: "leadType", label: "Lead Type", render: (r) => <LeadTypeBadge type={r.leadType} /> },
    { key: "status", label: "Status", render: (r) => <LeadStatusBadge status={r.status} /> },
    {
      key: "actions",
      label: "Actions",
      className: "text-right",
      render: (r) => (
        <div className="flex items-center justify-end gap-1">
          <Link href={`/admin/leads/${r.id}`} className="p-2 rounded-lg text-slate-600 hover:bg-slate-100" aria-label="View">
            <Eye className="w-4 h-4" />
          </Link>
          <Link href={`/admin/leads/${r.id}/edit`} className="p-2 rounded-lg text-slate-600 hover:bg-slate-100" aria-label="Edit">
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
      ),
    },
  ];

  return (
    <AdminShell title="Leads">
      <Breadcrumb items={[{ label: "Sales", href: "/admin/sales" }, { label: "Leads" }]} />
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Leads</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            The working list of all enquiries from every source.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <SheetSyncButtons target="leads" />
          <Link
            href="/admin/leads/new"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 shadow-sm"
          >
            <Plus className="w-4 h-4" /> Add Lead
          </Link>
        </div>
      </div>

      <DataTable<AdminLead>
        columns={columns}
        rows={rows}
        loading={loading}
        rowKey={(r) => r.id}
        search={search}
        onSearchChange={(v) => {
          setPage(1);
          setSearch(v);
        }}
        searchPlaceholder="Search by name, mobile, email, Tracking ID…"
        toolbar={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={destinationId}
              onChange={(e) => withPageReset(setDestinationId)(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
              aria-label="Destination filter"
            >
              <option value="">All destinations</option>
              {destinations.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <DateRangeFilter label="Travel date" value={travel} onChange={withPageReset(setTravel)} />
            <DateRangeFilter label="Created" value={created} onChange={withPageReset(setCreated)} />
            <select
              value={leadType}
              onChange={(e) => withPageReset(setLeadType)(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
              aria-label="Lead type filter"
            >
              <option value="">All lead types</option>
              {LEAD_TYPES.map((t) => (
                <option key={t} value={t}>
                  {LEAD_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
            <select
              value={source}
              onChange={(e) => {
                setPage(1);
                setSource(e.target.value);
              }}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
            >
              <option value="">All sources</option>
              {SOURCES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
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
                value={assignedToId}
                onChange={(e) => {
                  setPage(1);
                  setAssignedToId(e.target.value);
                }}
                className="px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
              >
                <option value="">All assignees</option>
                {salesUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.firstName} {u.lastName}
                  </option>
                ))}
              </select>
            )}
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1 px-3 py-2 text-sm font-medium text-slate-600 rounded-lg hover:bg-slate-100"
              >
                <X className="w-3.5 h-3.5" /> Clear filters
              </button>
            )}
          </div>
        }
      />
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} />

      <ConfirmModal
        open={confirm.open}
        title="Delete lead?"
        message="This will permanently remove this lead and cannot be undone. Any linked quotations or bookings will keep their own records."
        confirmText="Delete"
        loading={deleting}
        onCancel={() => setConfirm({ open: false, id: null })}
        onConfirm={remove}
      />
    </AdminShell>
  );
}
