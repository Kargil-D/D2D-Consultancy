"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLink, LogOut, UserCog, CalendarDays, Wallet, Bell, IndianRupee, Plane, Lock } from "lucide-react";
import Logo from "@/components/common/Logo";
import { ToastProvider } from "@/components/admin/ui/Toast";
import { useAuth } from "@/contexts/AuthContext";
import { notificationsApi } from "@/lib/adminApi";
import type { AdminSupplierPaymentDueNotification, AdminCustomerDepartureDueNotification, AdminQuotationUnlockRequestNotification } from "@/types/admin";
import { formatINR } from "@/utils/format";

interface AdminShellProps {
  children: React.ReactNode;
  title?: string;
}

export default function AdminShell({ children, title }: AdminShellProps) {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [supplierPaymentsDue, setSupplierPaymentsDue] = useState<AdminSupplierPaymentDueNotification[]>([]);
  const [customerDeparturesDue, setCustomerDeparturesDue] = useState<AdminCustomerDepartureDueNotification[]>([]);
  const [unlockRequests, setUnlockRequests] = useState<AdminQuotationUnlockRequestNotification[]>([]);

  const isAdmin = user?.roles.includes("admin") ?? false;
  // Departure alerts aren't master-only cost data — anyone who can already see travel dates on
  // the booking header (Bookings module view) gets them; Admin always has this via the matrix bypass.
  const canViewBookings = user?.permissions?.["Bookings"]?.canView ?? false;
  const initial = user?.name?.trim()?.[0]?.toUpperCase() ?? "?";
  const notificationCount = supplierPaymentsDue.length + customerDeparturesDue.length + unlockRequests.length;

  const fetchNotifications = () => {
    if (isAdmin) {
      notificationsApi.supplierPaymentsDue().then((res) => {
        if (res.success && res.data) setSupplierPaymentsDue(res.data);
      });
      notificationsApi.quotationUnlockRequests().then((res) => {
        if (res.success && res.data) setUnlockRequests(res.data);
      });
    }
    if (canViewBookings) {
      notificationsApi.customerDeparturesDue().then((res) => {
        if (res.success && res.data) setCustomerDeparturesDue(res.data);
      });
    }
  };

  // Admin-only: supplier payments due within 3 days or overdue, not yet fully paid.
  // Bookings-view: departures within 3 days or already under way, through the trip's end date.
  // Fetched once on load and refreshed each time the menu is opened, so neither goes far stale.
  useEffect(() => {
    fetchNotifications();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, canViewBookings]);

  useEffect(() => {
    if (!menuOpen) return;
    fetchNotifications();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menuOpen]);

  const dueLabel = (days: number) => {
    if (days < 0) return { text: `Overdue by ${-days} day${-days === 1 ? "" : "s"}`, tone: "text-rose-600" };
    if (days === 0) return { text: "Due today", tone: "text-amber-600" };
    return { text: `Due in ${days} day${days === 1 ? "" : "s"}`, tone: "text-slate-500" };
  };

  const departureTone = (n: AdminCustomerDepartureDueNotification) => {
    if (n.onTrip) return "text-teal-600";
    if (n.daysUntilDeparture === 0) return "text-amber-600";
    return "text-slate-500";
  };

  const handleLogout = () => {
    logout();
    router.push("/admin/login");
  };

  return (
    <ToastProvider>
      <div className="min-h-screen bg-slate-100">
        <header className="sticky top-0 z-40 bg-slate-900 text-white border-b border-white/10">
          <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Logo size="sm" tone="light" showWordmark={false} />
              <div className="text-sm font-semibold tracking-wide">
                Admin / Backend{title ? ` — ${title}` : ""}
              </div>
            </div>
            <div className="flex items-center gap-4">
              <Link
                href="/"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-white/70 hover:text-white"
              >
                View site
                <ExternalLink className="w-3 h-3" />
              </Link>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((o) => !o)}
                  className="relative w-8 h-8 rounded-full bg-gradient-to-br from-cyan-400 to-teal-500 flex items-center justify-center text-white text-xs font-bold"
                  aria-label="Account menu"
                >
                  {initial}
                  {notificationCount > 0 && (
                    <span
                      className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center border-2 border-slate-900"
                      aria-label={`${notificationCount} notification${notificationCount === 1 ? "" : "s"}`}
                    >
                      {notificationCount}
                    </span>
                  )}
                </button>
                {menuOpen && (
                  <>
                    <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
                    <div className="absolute right-0 mt-2 w-64 rounded-xl bg-white text-slate-900 shadow-xl border border-slate-200 z-20 overflow-hidden">
                      <div className="px-4 py-3 border-b border-slate-100">
                        <div className="text-sm font-semibold truncate">{user?.name ?? "—"}</div>
                        <div className="text-xs text-slate-500 truncate">{user?.email ?? "—"}</div>
                      </div>
                      {isAdmin && (
                        <div className="border-b border-slate-100">
                          <div className="flex items-center gap-1.5 px-4 pt-3 pb-1.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">
                            <Bell className="w-3.5 h-3.5" /> Supplier Payments Due
                          </div>
                          {supplierPaymentsDue.length === 0 ? (
                            <div className="px-4 pb-3 text-xs text-slate-400">Nothing due in the next 3 days.</div>
                          ) : (
                            <div className="max-h-64 overflow-y-auto pb-1">
                              {supplierPaymentsDue.map((n) => {
                                const label = dueLabel(n.daysUntilDue);
                                return (
                                  <button
                                    key={n.bookingId}
                                    type="button"
                                    onClick={() => {
                                      setMenuOpen(false);
                                      router.push(`/admin/bookings/${n.bookingId}`);
                                    }}
                                    className="w-full flex items-start gap-2 px-4 py-2 text-left hover:bg-slate-50"
                                  >
                                    <IndianRupee className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-slate-400" />
                                    <span className="min-w-0 flex-1">
                                      <span className="block text-sm text-slate-800 truncate">
                                        {n.bookingCode} · {n.customerName}
                                      </span>
                                      <span className="block text-xs text-slate-500 truncate">{n.destinationName}</span>
                                      <span className={`block text-xs font-medium ${label.tone}`}>
                                        {label.text} · Balance {formatINR(n.balanceDue)}
                                      </span>
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                      {isAdmin && unlockRequests.length > 0 && (
                        <div className="border-b border-slate-100">
                          <div className="flex items-center gap-1.5 px-4 pt-3 pb-1.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">
                            <Lock className="w-3.5 h-3.5" /> Quotation Unlock Requests
                          </div>
                          <div className="max-h-64 overflow-y-auto pb-1">
                            {unlockRequests.map((n) => (
                              <button
                                key={n.quotationId}
                                type="button"
                                onClick={() => {
                                  setMenuOpen(false);
                                  // The Unlock button lives on the booking; a quotation with no booking yet is opened directly.
                                  router.push(n.bookingId ? `/admin/bookings/${n.bookingId}` : `/admin/quotations/${n.quotationId}/edit`);
                                }}
                                className="w-full flex items-start gap-2 px-4 py-2 text-left hover:bg-slate-50"
                              >
                                <Lock className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-amber-500" />
                                <span className="min-w-0 flex-1">
                                  <span className="block text-sm text-slate-800 truncate">
                                    {n.code} · {n.customerName}
                                  </span>
                                  <span className="block text-xs text-slate-500 truncate">
                                    Requested by {n.requestedBy} · {new Date(n.requestedAt).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                                  </span>
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      {canViewBookings && (
                        <div className="border-b border-slate-100">
                          <div className="flex items-center gap-1.5 px-4 pt-3 pb-1.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">
                            <Plane className="w-3.5 h-3.5" /> Customer Departures
                          </div>
                          {customerDeparturesDue.length === 0 ? (
                            <div className="px-4 pb-3 text-xs text-slate-400">Nothing departing in the next 3 days.</div>
                          ) : (
                            <div className="max-h-64 overflow-y-auto pb-1">
                              {customerDeparturesDue.map((n) => (
                                <button
                                  key={n.bookingId}
                                  type="button"
                                  onClick={() => {
                                    setMenuOpen(false);
                                    router.push(`/admin/bookings/${n.bookingId}`);
                                  }}
                                  className="w-full flex items-start gap-2 px-4 py-2 text-left hover:bg-slate-50"
                                >
                                  <Plane className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-slate-400" />
                                  <span className="min-w-0 flex-1">
                                    <span className="block text-sm text-slate-800 truncate">
                                      {n.bookingCode} · {n.customerName}
                                    </span>
                                    <span className="block text-xs text-slate-500 truncate">{n.destinationName}</span>
                                    <span className={`block text-xs font-medium ${departureTone(n)}`}>{n.statusLabel}</span>
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          router.push("/admin/my-profile");
                        }}
                        className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50"
                      >
                        <UserCog className="w-4 h-4" /> My Profile
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          router.push("/admin/my-roster");
                        }}
                        className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50"
                      >
                        <CalendarDays className="w-4 h-4" /> My Roster
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          router.push("/admin/my-payslips");
                        }}
                        className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50"
                      >
                        <Wallet className="w-4 h-4" /> My Payslips
                      </button>
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-rose-600 hover:bg-rose-50 border-t border-slate-100"
                      >
                        <LogOut className="w-4 h-4" /> Logout
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </header>

        <div className="max-w-[1600px] mx-auto">
          <main className="bg-slate-100 p-4 sm:p-6 lg:p-8">{children}</main>
        </div>
      </div>
    </ToastProvider>
  );
}
