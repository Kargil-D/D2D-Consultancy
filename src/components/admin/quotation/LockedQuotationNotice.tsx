"use client";

import { useState } from "react";
import { Lock, Send, CheckCircle2 } from "lucide-react";
import { useToast } from "@/components/admin/ui/Toast";
import { quotationsApi } from "@/lib/adminApi";

/**
 * Shown to non-Admins in place of a quotation Admin has locked (from the quotations list, or when
 * opening it by URL). The only action is asking Admin to unlock it — Admin is notified in the
 * account menu and unlocks from the Booking screen.
 */
export default function LockedQuotationNotice({
  quotationId,
  alreadyRequested = false,
  compact = false,
}: {
  quotationId: string;
  /** A request is already pending — show it as sent. */
  alreadyRequested?: boolean;
  /** Tighter layout for use inside a modal. */
  compact?: boolean;
}) {
  const { notify } = useToast();
  const [sending, setSending] = useState(false);
  const [requested, setRequested] = useState(alreadyRequested);

  const request = async () => {
    if (sending) return;
    setSending(true);
    try {
      const res = await quotationsApi.requestUnlock(quotationId);
      if (!res.success) return notify(res.message || "Unable to send the request", "error");
      setRequested(true);
      notify("Unlock requested — Admin has been notified", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Unable to send the request", "error");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className={`text-center ${compact ? "py-2" : "rounded-2xl bg-white border border-slate-200 py-14 px-6"}`}>
      <div className="mx-auto w-12 h-12 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center">
        <Lock className="w-5 h-5 text-amber-600" />
      </div>
      <h2 className="mt-3 text-base font-bold text-slate-900">This quotation is locked by Admin</h2>
      <p className="mt-1 text-sm text-slate-500 max-w-sm mx-auto">
        It can&apos;t be opened or changed while locked. To modify it, ask Admin to unlock it.
      </p>
      {requested ? (
        <p className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700">
          <CheckCircle2 className="w-4 h-4" /> Unlock requested — Admin has been notified
        </p>
      ) : (
        <button
          type="button"
          onClick={request}
          disabled={sending}
          className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-amber-600 text-white text-sm font-semibold hover:bg-amber-700 disabled:opacity-50"
        >
          <Send className="w-4 h-4" /> {sending ? "Sending…" : "Request unlock"}
        </button>
      )}
    </div>
  );
}
