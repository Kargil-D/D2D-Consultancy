import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/apiError";
import { trackingCode } from "@/lib/idCodes";
import { bookingTotalPrice } from "@/lib/quotationPricing";
import type { Viewer } from "@/lib/permissions";
import {
  createPaymentRequestUrl,
  expirePaymentRequestUrl,
  fetchPaymentStatus,
  verifyOmniwareResponseHash,
  type OmniwareStatusRecord,
} from "@/lib/omniware";
import { PAYMENT_METHOD_CODES, type PaymentLinkCreateInput } from "@/lib/validation/paymentLink";
import { bookingSearchOr, bookingVisibilityScope, requireBookingAccess } from "@/services/bookingService";
import { sendPaymentLinkEmail } from "@/services/emailService";
import { Prisma } from "@/generated/prisma/client";
import type { GatewayPaymentStatus, PaymentGatewayTransaction, PaymentMode } from "@/generated/prisma/client";

const formatRupees = (n: number) => `₹${new Intl.NumberFormat("en-IN").format(Math.round(n))}`;

// ─── Booking picker ─────────────────────────────────────────────────────────

export interface PaymentLinkBookingOption {
  id: string;
  code: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  destinationName: string;
  status: string;
  total: number | null;
  received: number;
  balance: number | null;
}

const BOOKING_OPTION_SELECT = {
  id: true,
  status: true,
  totalAmount: true,
  lead: { select: { seq: true, customerName: true, mobile: true, email: true } },
  destination: { select: { name: true } },
  // Select only — margin/cost never leaves this service; just the computed totals do.
  quotation: { select: { marginPercent: true, gstPercent: true, items: { select: { qty: true, cost: true } } } },
  customerPayments: { select: { amount: true } },
} satisfies Prisma.BookingSelect;

function toBookingOption(b: Prisma.BookingGetPayload<{ select: typeof BOOKING_OPTION_SELECT }>): PaymentLinkBookingOption {
  const total = bookingTotalPrice(b);
  const received = b.customerPayments.reduce((sum, p) => sum + p.amount, 0);
  return {
    id: b.id,
    code: trackingCode(b.lead.seq),
    customerName: b.lead.customerName,
    customerPhone: b.lead.mobile,
    customerEmail: b.lead.email,
    destinationName: b.destination.name,
    status: b.status,
    total,
    received,
    balance: total === null ? null : Math.max(0, total - received),
  };
}

/** Bookings this viewer may raise a payment link against (same visibility rules as the Bookings list). */
export async function searchBookingsForPaymentLink(search: string, viewer: Viewer): Promise<PaymentLinkBookingOption[]> {
  const and: Prisma.BookingWhereInput[] = [bookingVisibilityScope(viewer)];
  if (search.trim()) and.push({ OR: bookingSearchOr(search.trim()) });
  const rows = await prisma.booking.findMany({
    where: { isDeleted: false, status: { not: "Cancelled" }, AND: and },
    select: BOOKING_OPTION_SELECT,
    orderBy: { createdDate: "desc" },
    take: 10,
  });
  return rows.map(toBookingOption);
}

// ─── Create / list / actions ────────────────────────────────────────────────

const LINK_INCLUDE = {
  booking: { select: { id: true, lead: { select: { seq: true } }, destination: { select: { name: true } } } },
} satisfies Prisma.PaymentGatewayTransactionInclude;

type LinkRow = Prisma.PaymentGatewayTransactionGetPayload<{ include: typeof LINK_INCLUDE }>;

/** Shape returned to the admin UI — rawResponse stays server-side. */
export function toPaymentLinkResponse(row: LinkRow) {
  const { booking, ...rest } = row;
  return {
    ...rest,
    rawResponse: undefined,
    bookingCode: booking ? trackingCode(booking.lead.seq) : null,
    bookingDestination: booking?.destination.name ?? null,
  };
}

function orderIdPrefix(bookingCode: string | null) {
  return bookingCode ? `D2D-${bookingCode}-` : "D2D-ADV-";
}

/**
 * Next free merchant order_id: D2D-<booking code>-<nn> for a booking (nn = attempt number on that
 * booking), or D2D-ADV-<base36 time> for an ad-hoc advance. Omniware rejects a reused order_id, so
 * attempts are never deleted — a failed create stays as a Failed row and keeps its number.
 */
async function nextOrderId(bookingId: string | null, bookingCode: string | null): Promise<string> {
  if (!bookingId || !bookingCode) return `${orderIdPrefix(null)}${Date.now().toString(36).toUpperCase()}`;
  const count = await prisma.paymentGatewayTransaction.count({ where: { bookingId } });
  return `${orderIdPrefix(bookingCode)}${String(count + 1).padStart(2, "0")}`;
}

function isUniqueViolation(err: unknown) {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

export interface CreatePaymentLinkContext {
  viewer: Viewer;
  createdByName: string;
  /** Public origin Omniware should send the customer back to, e.g. https://d2dholidays.com */
  baseUrl: string;
}

export async function createPaymentLink(input: PaymentLinkCreateInput, ctx: CreatePaymentLinkContext) {
  let bookingCode: string | null = null;
  if (input.bookingId) {
    await requireBookingAccess(input.bookingId, ctx.viewer);
    const booking = await prisma.booking.findUniqueOrThrow({ where: { id: input.bookingId }, select: BOOKING_OPTION_SELECT });
    if (booking.status === "Cancelled") throw new ApiError(400, "This booking is cancelled — payment links can't be raised against it");
    const option = toBookingOption(booking);
    if (option.balance !== null && input.amount > option.balance) {
      throw new ApiError(400, `Amount exceeds the balance due — total ${formatRupees(option.total ?? 0)}, received ${formatRupees(option.received)}, balance ${formatRupees(option.balance)}`);
    }
    bookingCode = option.code;
  }

  // Claim the order_id with a Pending row before calling the gateway, so two staff creating links
  // for the same booking at once can't both send the same order_id.
  let row: PaymentGatewayTransaction | null = null;
  for (let attempt = 0; attempt < 3 && !row; attempt++) {
    try {
      row = await prisma.paymentGatewayTransaction.create({
        data: {
          bookingId: input.bookingId ?? null,
          orderId: await nextOrderId(input.bookingId ?? null, bookingCode),
          amount: input.amount,
          description: input.description,
          paymentMethods: input.paymentMethods,
          customerName: input.customerName,
          customerPhone: input.customerPhone,
          customerEmail: input.customerEmail,
          customerCity: input.customerCity,
          customerZip: input.customerZip,
          source: "Staff",
          createdByName: ctx.createdByName,
        },
      });
    } catch (err) {
      if (!isUniqueViolation(err) || attempt === 2) throw err;
    }
  }
  if (!row) throw new ApiError(500, "Could not allocate an order id");

  let gateway: { url: string; uuid: string };
  try {
    gateway = await createPaymentRequestUrl({
      orderId: row.orderId,
      amount: input.amount,
      description: input.description,
      name: input.customerName,
      email: input.customerEmail,
      phone: input.customerPhone.replace(/[\s-]/g, ""),
      city: input.customerCity,
      zipCode: input.customerZip,
      returnUrl: `${ctx.baseUrl}/api/payments/omniware/return`,
      expiryInMinutes: input.expiryInMinutes,
      paymentOptions: input.paymentMethods.flatMap((m) => PAYMENT_METHOD_CODES[m]),
      udf1: input.bookingId ?? undefined,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Payment gateway error";
    await prisma.paymentGatewayTransaction.update({ where: { id: row.id }, data: { status: "Failed", responseMessage: message } });
    throw err;
  }

  const updated = await prisma.paymentGatewayTransaction.update({
    where: { id: row.id },
    data: {
      gatewayUuid: gateway.uuid,
      paymentUrl: gateway.url,
      expiresAt: new Date(Date.now() + input.expiryInMinutes * 60_000),
    },
    include: LINK_INCLUDE,
  });

  if (input.bookingId) {
    await prisma.bookingTimelineEvent.create({
      data: { bookingId: input.bookingId, message: `Payment link of ${formatRupees(input.amount)} created (${updated.orderId})` },
    });
  }

  let emailError: string | null = null;
  if (input.sendEmail) {
    try {
      return { link: toPaymentLinkResponse(await emailLink(updated)), emailError };
    } catch (err) {
      console.error("[paymentGatewayService] payment link email failed", err);
      emailError = "The link was created, but the email could not be sent. Copy the link or share it on WhatsApp instead.";
    }
  }
  return { link: toPaymentLinkResponse(updated), emailError };
}

async function emailLink(row: LinkRow): Promise<LinkRow> {
  if (!row.paymentUrl) throw new ApiError(400, "This link has no payment URL");
  await sendPaymentLinkEmail(row.customerEmail, {
    customerName: row.customerName,
    amount: row.amount,
    description: row.description,
    url: row.paymentUrl,
    expiresAt: row.expiresAt,
  });
  return prisma.paymentGatewayTransaction.update({ where: { id: row.id }, data: { lastEmailedAt: new Date() }, include: LINK_INCLUDE });
}

/** Pending links past their expiry can no longer be paid — flip them so lists show the truth. */
async function expireStaleLinks() {
  await prisma.paymentGatewayTransaction.updateMany({
    where: { status: "Pending", expiresAt: { lt: new Date() } },
    data: { status: "Expired" },
  });
}

/** Ad-hoc links (no booking) are visible to every Bookings user; booking links follow booking visibility. */
function linkVisibilityScope(viewer: Viewer): Prisma.PaymentGatewayTransactionWhereInput {
  return viewer.isAdmin ? {} : { OR: [{ bookingId: null }, { booking: bookingVisibilityScope(viewer) }] };
}

export interface PaymentLinkListQuery {
  search?: string;
  status?: GatewayPaymentStatus;
  page?: number;
  pageSize?: number;
}

export async function listPaymentLinks(query: PaymentLinkListQuery, viewer: Viewer) {
  await expireStaleLinks();
  const { search = "", status, page = 1, pageSize = 10 } = query;
  const scope = linkVisibilityScope(viewer);
  const and: Prisma.PaymentGatewayTransactionWhereInput[] = [scope];
  const term = search.trim();
  if (term) {
    and.push({
      OR: [
        { orderId: { contains: term, mode: "insensitive" } },
        { customerName: { contains: term, mode: "insensitive" } },
        { customerPhone: { contains: term } },
        { customerEmail: { contains: term, mode: "insensitive" } },
        { gatewayTransactionId: { contains: term, mode: "insensitive" } },
      ],
    });
  }
  const where: Prisma.PaymentGatewayTransactionWhereInput = { AND: and, ...(status && { status }) };

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const [total, items, collected, pending, unpaid] = await Promise.all([
    prisma.paymentGatewayTransaction.count({ where }),
    prisma.paymentGatewayTransaction.findMany({
      where,
      include: LINK_INCLUDE,
      orderBy: { createdDate: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.paymentGatewayTransaction.aggregate({
      where: { AND: [scope, { status: "Success", updatedDate: { gte: monthStart } }] },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.paymentGatewayTransaction.aggregate({ where: { AND: [scope, { status: "Pending" }] }, _sum: { amount: true }, _count: true }),
    prisma.paymentGatewayTransaction.count({ where: { AND: [scope, { status: { in: ["Failed", "Expired", "Cancelled"] } }] } }),
  ]);

  return {
    items: items.map(toPaymentLinkResponse),
    total,
    page,
    pageSize,
    summary: {
      collectedThisMonth: collected._sum.amount ?? 0,
      collectedThisMonthCount: collected._count,
      awaitingAmount: pending._sum.amount ?? 0,
      awaitingCount: pending._count,
      unpaidCount: unpaid,
    },
  };
}

async function requireLink(id: string, viewer: Viewer): Promise<LinkRow> {
  const row = await prisma.paymentGatewayTransaction.findFirst({ where: { id, ...linkVisibilityScope(viewer) }, include: LINK_INCLUDE });
  if (!row) throw new ApiError(404, "Payment link not found");
  return row;
}

export async function getPaymentLink(id: string, viewer: Viewer) {
  await expireStaleLinks();
  return toPaymentLinkResponse(await requireLink(id, viewer));
}

export async function resendPaymentLinkEmail(id: string, viewer: Viewer) {
  const row = await requireLink(id, viewer);
  if (row.status !== "Pending") throw new ApiError(400, `This link is ${row.status.toLowerCase()} — create a new one instead`);
  return toPaymentLinkResponse(await emailLink(row));
}

export async function cancelPaymentLink(id: string, viewer: Viewer, cancelledByName: string) {
  const row = await requireLink(id, viewer);
  if (row.status !== "Pending") throw new ApiError(400, `Only an unpaid link can be cancelled — this one is ${row.status.toLowerCase()}`);
  if (row.gatewayUuid) {
    try {
      await expirePaymentRequestUrl(row.gatewayUuid);
    } catch (err) {
      // TRANSACTION-IN-PROGRESS: the customer is paying right now — check before giving up.
      await refreshPaymentLinkStatus(id, viewer).catch(() => undefined);
      throw err;
    }
  }
  const updated = await prisma.paymentGatewayTransaction.update({
    where: { id },
    data: { status: "Cancelled", responseMessage: `Cancelled by ${cancelledByName}` },
    include: LINK_INCLUDE,
  });
  if (row.bookingId) {
    await prisma.bookingTimelineEvent.create({ data: { bookingId: row.bookingId, message: `Payment link ${row.orderId} cancelled by ${cancelledByName}` } });
  }
  return toPaymentLinkResponse(updated);
}

/** Staff-triggered reconciliation against Omniware's paymentstatus API (§6). */
export async function refreshPaymentLinkStatus(id: string, viewer: Viewer) {
  const row = await requireLink(id, viewer);
  const records = await fetchPaymentStatus(row.orderId);
  const outcome = outcomeFromStatusRecords(records);
  if (outcome) await applyOutcome(row.id, outcome);
  return toPaymentLinkResponse(await requireLink(id, viewer));
}

// ─── Gateway → us: return URL, webhook, outcome application ────────────────

interface GatewayOutcome {
  status: GatewayPaymentStatus;
  transactionId: string | null;
  paymentMode: string | null;
  paymentChannel: string | null;
  responseCode: number | null;
  responseMessage: string | null;
  /** What the merchant asked for (amount_orig), falling back to what the customer paid (amount). */
  amountOrig: number | null;
  amountPaid: number | null;
  raw: Record<string, unknown>;
}

/** Appendix 4 response codes → our status. In-flight codes keep the link Pending. */
function statusFromCode(code: number): GatewayPaymentStatus {
  if (code === 0) return "Success";
  if (code === 1043) return "Cancelled";
  if (code === 1006 || code === 1047 || code === 1088) return "Pending";
  return "Failed";
}

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const str = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : typeof v === "number" ? String(v) : null);

function outcomeFromPayload(p: Record<string, unknown>): GatewayOutcome | null {
  const code = num(p.response_code);
  if (code === null) return null;
  return {
    status: statusFromCode(code),
    transactionId: str(p.transaction_id),
    // §2.3 uses payment_mode; the §12 webhook calls the same field payment_method.
    paymentMode: str(p.payment_mode) ?? str(p.payment_method),
    paymentChannel: str(p.payment_channel),
    responseCode: code,
    responseMessage: str(p.error_desc) ?? str(p.response_message),
    amountOrig: num(p.amount_orig),
    amountPaid: num(p.amount),
    raw: p,
  };
}

/** One order can have several attempts (e.g. a failed card, then UPI) — any success wins, else the latest. */
function outcomeFromStatusRecords(records: OmniwareStatusRecord[]): GatewayOutcome | null {
  if (records.length === 0) return null;
  const success = records.find((r) => Number(r.response_code) === 0);
  const pick = success ?? [...records].sort((a, b) => String(b.payment_datetime ?? "").localeCompare(String(a.payment_datetime ?? "")))[0];
  return outcomeFromPayload(pick as Record<string, unknown>);
}

function toPaymentMode(mode: string | null): PaymentMode {
  const m = (mode ?? "").toLowerCase();
  if (m.includes("upi")) return "UPI";
  if (m.includes("net")) return "BankTransfer";
  if (m.includes("card") || m.includes("emi")) return "Card";
  return "Other";
}

/**
 * The single place a gateway result is written. Idempotent and race-safe: the return URL and the
 * webhook for the same payment usually arrive together, and only the call whose conditional update
 * flips the row to Success creates the BookingCustomerPayment. A Success is never downgraded.
 */
async function applyOutcome(txnId: string, outcome: GatewayOutcome) {
  const txn = await prisma.paymentGatewayTransaction.findUnique({ where: { id: txnId } });
  if (!txn || txn.status === "Success") return;

  const gatewayFields = {
    gatewayTransactionId: outcome.transactionId,
    gatewayPaymentMode: outcome.paymentMode,
    gatewayPaymentChannel: outcome.paymentChannel,
    responseCode: outcome.responseCode,
    responseMessage: outcome.responseMessage,
    rawResponse: outcome.raw as Prisma.InputJsonValue,
  };

  if (outcome.status === "Success") {
    // Merchant-requested amount must match what we asked for; with a customer-surcharge account only
    // `amount` (incl. surcharge) may come back, which must then be at least our amount.
    const amountOk = outcome.amountOrig !== null ? Math.round(outcome.amountOrig) === txn.amount : (outcome.amountPaid ?? 0) >= txn.amount;
    if (!amountOk) {
      await prisma.paymentGatewayTransaction.update({
        where: { id: txnId },
        data: { ...gatewayFields, status: "Failed", responseMessage: `Amount mismatch — gateway reported ${outcome.amountOrig ?? outcome.amountPaid}. Verify in the Omniware portal before recording manually.` },
      });
      if (txn.bookingId) {
        await prisma.bookingTimelineEvent.create({ data: { bookingId: txn.bookingId, message: `Online payment ${txn.orderId} flagged: amount mismatch — needs manual check` } });
      }
      return;
    }

    await prisma.$transaction(async (tx) => {
      const claimed = await tx.paymentGatewayTransaction.updateMany({
        where: { id: txnId, status: { not: "Success" } },
        data: { ...gatewayFields, status: "Success" },
      });
      if (claimed.count === 0 || !txn.bookingId) return;
      // Recorded even if it now exceeds the booking total (e.g. cash was logged meanwhile) — the money
      // has been taken, so the ledger must show it; staff reconcile any overpayment manually.
      const payment = await tx.bookingCustomerPayment.create({
        data: {
          bookingId: txn.bookingId,
          paymentDate: new Date(),
          paymentMode: toPaymentMode(outcome.paymentMode),
          amount: txn.amount,
          transactionReference: outcome.transactionId ?? txn.orderId,
          remarks: `Paid online via Omniware${outcome.paymentChannel ? ` (${outcome.paymentChannel})` : ""} · ${txn.orderId}`,
        },
      });
      await tx.paymentGatewayTransaction.update({ where: { id: txnId }, data: { customerPaymentId: payment.id } });
      await tx.bookingTimelineEvent.create({
        data: { bookingId: txn.bookingId, message: `Customer payment received online: ${formatRupees(txn.amount)} (${txn.orderId})` },
      });
    });
    return;
  }

  // Non-success: record details; only move status if the link was still open (or lazily expired).
  const statusUpdate = outcome.status !== "Pending" && (txn.status === "Pending" || txn.status === "Expired") ? { status: outcome.status } : {};
  await prisma.paymentGatewayTransaction.update({ where: { id: txnId }, data: { ...gatewayFields, ...statusUpdate } });
}

/**
 * Handles a payload Omniware sent us — via the customer's browser (return URL) or server-to-server
 * (webhook). The hash is checked first (a browser-relayed "failure" can be edited into "success").
 * A claimed success is then confirmed with the paymentstatus API; if that API is unreachable (e.g. our
 * IP isn't whitelisted yet) the hash-verified payload is accepted on its own.
 * Returns the orderId so the return route can redirect to the result page.
 */
export async function handleGatewayPayload(payload: Record<string, string>): Promise<string | null> {
  const orderId = payload.order_id?.trim() || null;
  if (!verifyOmniwareResponseHash(payload)) {
    console.warn("[paymentGatewayService] rejected gateway payload with invalid hash", { orderId });
    return orderId;
  }
  if (!orderId) return null;

  const txn = await prisma.paymentGatewayTransaction.findUnique({ where: { orderId } });
  if (!txn) {
    console.warn("[paymentGatewayService] gateway payload for unknown order", { orderId });
    return orderId;
  }

  let outcome = outcomeFromPayload(payload);
  if (outcome?.status === "Success") {
    try {
      const confirmed = outcomeFromStatusRecords(await fetchPaymentStatus(orderId));
      if (confirmed) outcome = confirmed;
    } catch (err) {
      console.warn("[paymentGatewayService] paymentstatus confirmation unavailable, using hash-verified payload", err);
    }
  }
  if (outcome) await applyOutcome(txn.id, outcome);
  return orderId;
}

/** Public result page lookup — status/amount/description only, nothing personal. */
export async function getPaymentResult(orderId: string) {
  await expireStaleLinks();
  const txn = await prisma.paymentGatewayTransaction.findUnique({
    where: { orderId },
    select: { id: true, orderId: true, amount: true, description: true, status: true, gatewayTransactionId: true, responseMessage: true },
  });
  if (txn?.status === "Pending") {
    // The browser can land here before the webhook — ask Omniware directly once.
    try {
      const outcome = outcomeFromStatusRecords(await fetchPaymentStatus(orderId));
      if (outcome) {
        await applyOutcome(txn.id, outcome);
        return prisma.paymentGatewayTransaction.findUnique({
          where: { orderId },
          select: { id: true, orderId: true, amount: true, description: true, status: true, gatewayTransactionId: true, responseMessage: true },
        });
      }
    } catch {
      // Status API unreachable — show the pending state; the webhook will settle it.
    }
  }
  return txn;
}
