import Link from "next/link";
import { CheckCircle2, XCircle, Clock, AlertTriangle } from "lucide-react";
import Navbar from "@/components/navbar/Navbar";
import Footer from "@/components/footer/Footer";
import { getPaymentResult } from "@/services/paymentGatewayService";

export const dynamic = "force-dynamic";
export const metadata = { title: "Payment status — D2D Holidays", robots: { index: false } };

const formatINR = (v: number) => `₹${new Intl.NumberFormat("en-IN").format(v)}`;

/** Where Omniware's return URL lands the customer (via /api/payments/omniware/return). Shows status only — no personal data. */
export default async function PaymentResultPage({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const { order } = await searchParams;
  const txn = order ? await getPaymentResult(order).catch(() => null) : null;

  const view = !txn
    ? { icon: <AlertTriangle className="w-8 h-8 text-amber-600" />, bg: "bg-amber-50", title: "We couldn't find this payment", text: "If money was deducted, don't worry — contact us with your bank reference and we'll sort it out." }
    : txn.status === "Success"
      ? { icon: <CheckCircle2 className="w-8 h-8 text-emerald-600" />, bg: "bg-emerald-50", title: "Payment successful", text: "Thank you! Your payment has been received and added to your booking. A confirmation is on its way." }
      : txn.status === "Pending"
        ? { icon: <Clock className="w-8 h-8 text-cyan-600" />, bg: "bg-cyan-50", title: "We're confirming your payment", text: "This usually takes a minute. You don't need to pay again — we'll update your booking as soon as the bank confirms." }
        : txn.status === "Cancelled"
          ? { icon: <XCircle className="w-8 h-8 text-slate-500" />, bg: "bg-slate-100", title: "Payment cancelled", text: "No money was taken. You can use the same link again while it's still valid, or ask us for a new one." }
          : txn.status === "Expired"
            ? { icon: <XCircle className="w-8 h-8 text-slate-500" />, bg: "bg-slate-100", title: "This payment link has expired", text: "Please contact us and we'll send you a new link." }
            : { icon: <XCircle className="w-8 h-8 text-rose-600" />, bg: "bg-rose-50", title: "Payment failed", text: "Your payment didn't go through. If money was deducted it will be refunded automatically by your bank. Please try again or contact us." };

  return (
    <>
      <Navbar />
      <main className="min-h-[70vh] bg-slate-50 px-4 py-28">
        <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <div className={`mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full ${view.bg}`}>{view.icon}</div>
          <h1 className="text-xl font-bold text-slate-900">{view.title}</h1>
          {txn && (
            <>
              <p className="mt-3 text-3xl font-bold text-slate-900">{formatINR(txn.amount)}</p>
              <p className="mt-1 text-sm text-slate-500">{txn.description}</p>
            </>
          )}
          <p className="mt-4 text-sm text-slate-600">{view.text}</p>
          {txn && (
            <dl className="mt-6 space-y-1.5 rounded-xl bg-slate-50 p-4 text-left text-xs">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Order ID</dt>
                <dd className="font-mono text-slate-800">{txn.orderId}</dd>
              </div>
              {txn.gatewayTransactionId && (
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Transaction ID</dt>
                  <dd className="font-mono text-slate-800">{txn.gatewayTransactionId}</dd>
                </div>
              )}
            </dl>
          )}
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link href="/account/activities" className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700">
              View my bookings
            </Link>
            <Link href="/contact-us" className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              Contact us
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
