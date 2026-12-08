"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import Drawer from "@/components/admin/ui/Drawer";
import { Field, inputCls, selectCls } from "@/components/admin/ui/Field";
import { useToast } from "@/components/admin/ui/Toast";
import { paymentLinksApi } from "@/lib/adminApi";
import type { AdminPaymentLink, PaymentLinkBookingOption, PaymentLinkMethod } from "@/types/admin";

interface Props {
  open: boolean;
  onClose: () => void;
  /** Called once the gateway returned a link (emailError set when the link exists but the email failed). */
  onCreated: (link: AdminPaymentLink, emailError: string | null) => void;
  /** Pre-select a booking (e.g. opened from a booking's Payments tab). */
  initialBooking?: { id: string; code: string } | null;
}

const VALIDITY_OPTIONS = [
  { minutes: 15, label: "15 minutes" },
  { minutes: 60, label: "1 hour" },
  { minutes: 24 * 60, label: "1 day" },
  { minutes: 3 * 24 * 60, label: "3 days" },
  { minutes: 7 * 24 * 60, label: "7 days" },
];

const METHODS: { key: PaymentLinkMethod; label: string }[] = [
  { key: "UPI", label: "UPI" },
  { key: "Card", label: "Card" },
  { key: "NetBanking", label: "Net banking" },
  { key: "Wallet", label: "Wallet" },
];

const formatINR = (v: number) => `₹${new Intl.NumberFormat("en-IN").format(v)}`;

interface FormState {
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  customerCity: string;
  customerZip: string;
  amount: string;
  expiryInMinutes: number;
  description: string;
  paymentMethods: PaymentLinkMethod[];
  sendEmail: boolean;
}

const emptyForm = (): FormState => ({
  customerName: "",
  customerPhone: "",
  customerEmail: "",
  customerCity: "",
  customerZip: "",
  amount: "",
  expiryInMinutes: 3 * 24 * 60,
  description: "",
  paymentMethods: ["UPI", "Card", "NetBanking"],
  sendEmail: true,
});

const defaultDescription = (b: PaymentLinkBookingOption) => `Advance for ${b.destinationName} — Booking ${b.code}`;

export default function PaymentLinkDrawer({ open, onClose, onCreated, initialBooking }: Props) {
  const { notify } = useToast();
  const [form, setForm] = useState<FormState>(emptyForm);
  const [booking, setBooking] = useState<PaymentLinkBookingOption | null>(null);
  const [bookingSearch, setBookingSearch] = useState("");
  const [options, setOptions] = useState<PaymentLinkBookingOption[]>([]);
  const [showOptions, setShowOptions] = useState(false);
  const [saving, setSaving] = useState(false);
  // Description follows the selected booking until staff type their own.
  const descriptionTouched = useRef(false);

  const patch = (p: Partial<FormState>) => setForm((f) => ({ ...f, ...p }));

  const selectBooking = (b: PaymentLinkBookingOption | null) => {
    setBooking(b);
    setShowOptions(false);
    setBookingSearch("");
    if (!b) return;
    setForm((f) => ({
      ...f,
      customerName: b.customerName,
      customerPhone: b.customerPhone,
      customerEmail: b.customerEmail ?? "",
      description: descriptionTouched.current ? f.description : defaultDescription(b),
    }));
  };

  // Reset each time the drawer opens; resolve the pre-selected booking by its tracking code.
  useEffect(() => {
    if (!open) return;
    setForm(emptyForm());
    setBooking(null);
    setBookingSearch("");
    descriptionTouched.current = false;
    if (initialBooking) {
      paymentLinksApi.bookingOptions(initialBooking.code).then((res) => {
        const match = res.success ? res.data.find((o) => o.id === initialBooking.id) : undefined;
        if (match) selectBooking(match);
      });
    }
    // selectBooking only touches state setters — safe to omit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialBooking?.id]);

  // Debounced booking search.
  useEffect(() => {
    if (!open || !showOptions) return;
    const t = setTimeout(() => {
      paymentLinksApi.bookingOptions(bookingSearch).then((res) => setOptions(res.success ? res.data : []));
    }, 250);
    return () => clearTimeout(t);
  }, [bookingSearch, showOptions, open]);

  const amount = Number(form.amount) || 0;
  const amountError = useMemo(() => {
    if (!form.amount) return undefined;
    if (!Number.isInteger(amount) || amount < 1) return "Enter a whole rupee amount of at least ₹1";
    if (booking?.balance != null && amount > booking.balance) return `Exceeds the balance due of ${formatINR(booking.balance)}`;
    return undefined;
  }, [form.amount, amount, booking]);

  const toggleMethod = (m: PaymentLinkMethod) =>
    patch({ paymentMethods: form.paymentMethods.includes(m) ? form.paymentMethods.filter((x) => x !== m) : [...form.paymentMethods, m] });

  const submit = async () => {
    if (!form.customerName.trim() || !form.customerPhone.trim() || !form.customerEmail.trim()) return notify("Name, phone and email are required", "error");
    if (!form.customerCity.trim()) return notify("City is required by the payment gateway", "error");
    if (!/^[0-9]{6}$/.test(form.customerZip.trim())) return notify("Enter a 6-digit PIN code", "error");
    if (!amount || amountError) return notify(amountError ?? "Enter an amount", "error");
    if (!form.description.trim()) return notify("Description is required", "error");
    if (form.paymentMethods.length === 0) return notify("Select at least one payment method", "error");

    setSaving(true);
    try {
      const res = await paymentLinksApi.create({
        bookingId: booking?.id ?? null,
        customerName: form.customerName.trim(),
        customerPhone: form.customerPhone.trim(),
        customerEmail: form.customerEmail.trim(),
        customerCity: form.customerCity.trim(),
        customerZip: form.customerZip.trim(),
        amount,
        expiryInMinutes: form.expiryInMinutes,
        description: form.description.trim(),
        paymentMethods: METHODS.map((m) => m.key).filter((k) => form.paymentMethods.includes(k)),
        sendEmail: form.sendEmail,
      });
      if (!res.success || !res.data) return notify(res.message || "Unable to create payment link", "error");
      onCreated(res.data.link, res.data.emailError);
    } finally {
      setSaving(false);
    }
  };

  const sectionCls = "text-xs font-bold uppercase tracking-wider text-slate-500 mb-3";

  return (
    <Drawer
      open={open}
      title="New payment link"
      onClose={onClose}
      width="md"
      footer={
        <>
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-slate-700 rounded-lg hover:bg-slate-100">
            Cancel
          </button>
          <button onClick={submit} disabled={saving || !!amountError} className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50">
            {saving ? "Generating…" : "Generate payment link"}
          </button>
        </>
      }
    >
      <div className="space-y-7">
        {/* 1 · Booking */}
        <section>
          <h3 className={sectionCls}>1 · Booking (optional)</h3>
          <Field label="Link to booking">
            {booking ? (
              <div className="flex items-center justify-between rounded-lg border border-blue-300 bg-blue-50/50 px-3 py-2 text-sm text-slate-800">
                <span className="truncate">
                  {booking.code} · {booking.customerName} · {booking.destinationName}
                </span>
                <button type="button" onClick={() => selectBooking(null)} className="ml-2 text-slate-400 hover:text-slate-700" aria-label="Clear booking">
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  className={`${inputCls} pl-9`}
                  placeholder="Search by booking ID, customer name or phone"
                  value={bookingSearch}
                  onChange={(e) => setBookingSearch(e.target.value)}
                  onFocus={() => setShowOptions(true)}
                  onBlur={() => setTimeout(() => setShowOptions(false), 150)}
                />
                {showOptions && options.length > 0 && (
                  <ul className="absolute z-10 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                    {options.map((o) => (
                      <li key={o.id}>
                        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => selectBooking(o)} className="w-full px-3 py-2 text-left text-sm hover:bg-slate-50">
                          <span className="font-medium text-slate-800">{o.code} · {o.customerName}</span>
                          <span className="block text-xs text-slate-500">
                            {o.destinationName}
                            {o.balance !== null && ` · Balance ${formatINR(o.balance)}`}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </Field>

          {booking && (
            <div className="mt-3 grid grid-cols-3 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
              <div>
                <p className="text-xs text-slate-500">Booking total</p>
                <p className="font-semibold text-slate-900">{booking.total !== null ? formatINR(booking.total) : "—"}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Received so far</p>
                <p className="font-semibold text-emerald-600">{formatINR(booking.received)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Balance due</p>
                <p className="font-semibold text-rose-600">{booking.balance !== null ? formatINR(booking.balance) : "—"}</p>
              </div>
            </div>
          )}
          <p className="mt-2 text-xs text-slate-500">
            Customer details below are filled from the booking. Leave the booking empty to collect an ad-hoc advance.
          </p>
        </section>

        {/* 2 · Customer */}
        <section>
          <h3 className={sectionCls}>2 · Customer</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Full name" required>
              <input className={inputCls} value={form.customerName} onChange={(e) => patch({ customerName: e.target.value })} />
            </Field>
            <Field label="Phone" required>
              <input className={inputCls} value={form.customerPhone} onChange={(e) => patch({ customerPhone: e.target.value })} placeholder="+91 98450 12345" />
            </Field>
            <Field label="Email" required className="sm:col-span-2">
              <input type="email" className={inputCls} value={form.customerEmail} onChange={(e) => patch({ customerEmail: e.target.value })} />
            </Field>
            <Field label="City" required>
              <input className={inputCls} value={form.customerCity} onChange={(e) => patch({ customerCity: e.target.value })} />
            </Field>
            <Field label="PIN code" required>
              <input className={inputCls} inputMode="numeric" maxLength={6} value={form.customerZip} onChange={(e) => patch({ customerZip: e.target.value.replace(/\D/g, "") })} />
            </Field>
          </div>
          <p className="mt-2 text-xs text-slate-500">City, PIN code and country are required by the payment gateway. Country is sent as India (IND).</p>
        </section>

        {/* 3 · Payment */}
        <section>
          <h3 className={sectionCls}>3 · Payment</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Amount (INR)" required error={amountError}>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-500">₹</span>
                <input className={`${inputCls} pl-7`} inputMode="numeric" value={form.amount} onChange={(e) => patch({ amount: e.target.value.replace(/\D/g, "") })} />
              </div>
            </Field>
            <Field label="Link valid for">
              <select className={selectCls} value={form.expiryInMinutes} onChange={(e) => patch({ expiryInMinutes: Number(e.target.value) })}>
                {VALIDITY_OPTIONS.map((o) => (
                  <option key={o.minutes} value={o.minutes}>{o.label}</option>
                ))}
              </select>
            </Field>
          </div>

          {booking?.balance != null && booking.balance > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={() => patch({ amount: String(booking.balance) })} className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-600 hover:bg-slate-50">
                Pay full balance {formatINR(booking.balance)}
              </button>
              <button type="button" onClick={() => patch({ amount: String(Math.round((booking.balance ?? 0) / 2)) })} className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-600 hover:bg-slate-50">
                50% of balance
              </button>
            </div>
          )}

          <Field label="Description shown to customer" required className="mt-4">
            <input
              className={inputCls}
              maxLength={255}
              value={form.description}
              onChange={(e) => {
                descriptionTouched.current = true;
                patch({ description: e.target.value });
              }}
            />
          </Field>

          <div className="mt-4">
            <span className="block mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">Payment methods offered</span>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {METHODS.map((m) => (
                <label key={m.key} className="inline-flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" className="h-4 w-4 rounded border-slate-300 text-blue-600" checked={form.paymentMethods.includes(m.key)} onChange={() => toggleMethod(m.key)} />
                  {m.label}
                </label>
              ))}
            </div>
          </div>

          <label className="mt-5 flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600" checked={form.sendEmail} onChange={(e) => patch({ sendEmail: e.target.checked })} />
            <span>
              <span className="block text-sm font-semibold text-slate-900">Email the link to the customer now</span>
              <span className="block text-xs text-slate-500">Sends from the usual D2D mailbox. You can also copy the link or share it on WhatsApp after it&apos;s created.</span>
            </span>
          </label>
        </section>
      </div>
    </Drawer>
  );
}
