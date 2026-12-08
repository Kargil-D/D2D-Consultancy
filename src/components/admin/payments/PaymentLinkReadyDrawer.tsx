"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink, Mail, MessageCircle, RefreshCw } from "lucide-react";
import Drawer from "@/components/admin/ui/Drawer";
import ConfirmModal from "@/components/admin/ui/ConfirmModal";
import { useToast } from "@/components/admin/ui/Toast";
import { paymentLinksApi } from "@/lib/adminApi";
import PaymentLinkStatusBadge from "@/components/admin/payments/PaymentLinkStatusBadge";
import type { AdminPaymentLink, PaymentLinkMethod } from "@/types/admin";

interface Props {
  link: AdminPaymentLink | null;
  onClose: () => void;
  /** Called with the updated row after resend / cancel / status check. */
  onChanged: (link: AdminPaymentLink) => void;
}

const METHOD_LABELS: Record<PaymentLinkMethod, string> = { UPI: "UPI", Card: "Card", NetBanking: "Net banking", Wallet: "Wallet" };
const formatINR = (v: number) => `₹${new Intl.NumberFormat("en-IN").format(v)}`;
const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });

/** wa.me needs digits only with country code — bare 10-digit Indian numbers get 91 prefixed. */
function whatsappHref(link: AdminPaymentLink) {
  const digits = link.customerPhone.replace(/\D/g, "");
  const phone = digits.length === 10 ? `91${digits}` : digits;
  const text = `Hi ${link.customerName}, please complete your payment of ${formatINR(link.amount)} for ${link.description} using this secure link: ${link.paymentUrl}`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

export default function PaymentLinkReadyDrawer({ link, onClose, onChanged }: Props) {
  const { notify } = useToast();
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState<"email" | "cancel" | "refresh" | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  if (!link) return null;
  const open = link.status === "Pending";

  const copy = async () => {
    if (!link.paymentUrl) return;
    await navigator.clipboard.writeText(link.paymentUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const run = async (kind: "email" | "cancel" | "refresh") => {
    setBusy(kind);
    try {
      const res = kind === "email" ? await paymentLinksApi.resendEmail(link.id) : kind === "cancel" ? await paymentLinksApi.cancel(link.id) : await paymentLinksApi.refresh(link.id);
      if (!res.success || !res.data) return notify(res.message || "Something went wrong", "error");
      notify(kind === "email" ? `Emailed to ${link.customerEmail}` : kind === "cancel" ? "Payment link cancelled" : `Status: ${res.data.status}`, "success");
      onChanged(res.data);
    } finally {
      setBusy(null);
      setConfirmCancel(false);
    }
  };

  const details: [string, string][] = [
    ["Order ID", link.orderId],
    ["Booking", link.bookingCode ? `${link.bookingCode}${link.bookingDestination ? ` · ${link.bookingDestination}` : ""}` : "Ad-hoc advance"],
    ["Expires", link.expiresAt ? formatDateTime(link.expiresAt) : "—"],
    ["Methods", link.paymentMethods.map((m) => METHOD_LABELS[m]).join(" · ")],
    ["Created by", link.createdByName ?? "—"],
  ];
  if (link.gatewayTransactionId) details.push(["Transaction ID", link.gatewayTransactionId]);
  if (link.gatewayPaymentMode) details.push(["Paid via", [link.gatewayPaymentMode, link.gatewayPaymentChannel].filter(Boolean).join(" · ")]);
  if (link.responseMessage && link.status !== "Success") details.push(["Gateway message", link.responseMessage]);

  const actionBtn = "inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50";

  return (
    <Drawer
      open
      title={open ? "Payment link ready" : "Payment link"}
      onClose={onClose}
      width="md"
      footer={
        <div className="flex w-full items-center justify-between">
          {open ? (
            <button onClick={() => setConfirmCancel(true)} disabled={busy !== null} className="rounded-lg border border-rose-200 px-4 py-2 text-sm font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50">
              Cancel this link
            </button>
          ) : (
            <span />
          )}
          <button onClick={onClose} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
            Done
          </button>
        </div>
      }
    >
      <div className="text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50">
          <Check className="h-6 w-6 text-emerald-600" />
        </div>
        <p className="text-3xl font-bold text-slate-900">{formatINR(link.amount)}</p>
        <p className="mt-1 text-sm text-slate-500">{link.description}</p>
        <div className="mt-2 flex items-center justify-center gap-2 text-xs">
          {open && link.lastEmailedAt ? (
            <>
              <span className="rounded bg-blue-50 px-2 py-0.5 font-medium text-blue-700">Link sent</span>
              <span className="text-slate-500">Emailed to {link.customerEmail}</span>
            </>
          ) : (
            <PaymentLinkStatusBadge status={link.status} />
          )}
        </div>
      </div>

      {link.paymentUrl && (
        <div className="mt-6">
          <span className="block mb-1.5 text-xs font-semibold text-slate-600">Payment link</span>
          <div className="flex gap-2">
            <input readOnly value={link.paymentUrl} onFocus={(e) => e.currentTarget.select()} className="w-full min-w-0 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-700" />
            <button onClick={copy} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800">
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      )}

      <dl className="mt-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
        {details.map(([k, v]) => (
          <div key={k} className="grid grid-cols-2 gap-3">
            <dt className="text-slate-500">{k}</dt>
            <dd className={`text-slate-800 ${k === "Order ID" || k === "Transaction ID" ? "font-mono" : ""}`}>{v}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-4 grid grid-cols-3 gap-2">
        {open ? (
          <>
            <button onClick={() => run("email")} disabled={busy !== null} className={actionBtn}>
              <Mail className="h-3.5 w-3.5" /> {busy === "email" ? "Sending…" : link.lastEmailedAt ? "Re-send email" : "Send email"}
            </button>
            <a href={whatsappHref(link)} target="_blank" rel="noreferrer" className={actionBtn}>
              <MessageCircle className="h-3.5 w-3.5" /> Share on WhatsApp
            </a>
            <a href={link.paymentUrl ?? "#"} target="_blank" rel="noreferrer" className={actionBtn}>
              <ExternalLink className="h-3.5 w-3.5" /> Open link
            </a>
          </>
        ) : null}
        {(link.status === "Pending" || link.status === "Expired" || link.status === "Failed") && (
          <button onClick={() => run("refresh")} disabled={busy !== null} className={`${actionBtn} col-span-3`}>
            <RefreshCw className={`h-3.5 w-3.5 ${busy === "refresh" ? "animate-spin" : ""}`} /> Check status with gateway
          </button>
        )}
      </div>

      <div className="mt-6">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">What happens next</h4>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-slate-600">
          <li>The customer opens the link and pays on the gateway&apos;s secure page ({link.paymentMethods.map((m) => METHOD_LABELS[m]).join(", ")}).</li>
          <li>The gateway notifies our server. We check the hash and confirm the status with the gateway before trusting it.</li>
          <li>
            {link.bookingCode
              ? `On success, ${formatINR(link.amount)} is added to Booking ${link.bookingCode}'s Customer Payments automatically and a timeline entry is written.`
              : `On success, this link is marked Paid here. It isn't tied to a booking, so record it against one manually if needed.`}
          </li>
          <li>If the link is not paid by the expiry time, its status changes to Expired. You can then create a new link.</li>
        </ol>
      </div>

      <ConfirmModal
        open={confirmCancel}
        title="Cancel this payment link?"
        message={`The customer will no longer be able to pay ${formatINR(link.amount)} using this link. This can't be undone — you'd need to create a new link.`}
        confirmText="Cancel link"
        loading={busy === "cancel"}
        onConfirm={() => run("cancel")}
        onCancel={() => setConfirmCancel(false)}
      />
    </Drawer>
  );
}
