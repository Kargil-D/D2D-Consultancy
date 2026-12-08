import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { trackingCode, parseTrackingCode } from "@/lib/idCodes";
import { ApiError } from "@/lib/apiError";
import { bookingTotalPrice, type QuotationPricingInput } from "@/lib/quotationPricing";
import { quotationSyncHash, quotationSyncSnapshot, type QuotationSyncSnapshot, type QuotationSyncSource } from "@/lib/quotationSyncHash";
import { diffQuotationSnapshots, redactQuotationChanges, type QuotationChangeLine } from "@/lib/quotationChanges";
import type { Viewer } from "@/lib/permissions";
import type { Paginated, QuotationActivityItem, QuotationChangeStatus, QuotationHotelOptionGroup, QuotationTransferItem } from "@/types/admin";
import { Prisma } from "@/generated/prisma/client";
import type { BookingStatus, BookingDocumentType, BookingServiceType } from "@/generated/prisma/client";
import type {
  BookingFlightInput,
  BookingHotelInput,
  BookingActivityInput,
  BookingTransferInput,
  BookingVisaInput,
  BookingInsuranceInput,
  BookingPassengerInput,
  CustomerPaymentInput,
  SupplierPaymentInput,
} from "@/lib/validation/booking";

type Tx = Prisma.TransactionClient;

const BOOKING_INCLUDE = {
  lead: true,
  destination: true,
  // Plain `quotation: true` only pulls the Quotation's own scalar columns — `items` and
  // `salesExecutive` are relations on Quotation itself, so BookingDetail's pricing calc
  // (selectedQuotation.items.reduce(...)) and Sales Executive display need them nested
  // explicitly, or they come back undefined despite AdminQuotation typing them as required.
  quotation: { include: { items: { orderBy: { sortOrder: "asc" as const } }, salesExecutive: true } },
  bookingExecutive: true,
  customerSupport: true,
  documents: { orderBy: { uploadedDate: "desc" as const } },
  passengers: { orderBy: { sortOrder: "asc" as const } },
  flights: { orderBy: { sortOrder: "asc" as const } },
  hotels: { orderBy: { sortOrder: "asc" as const } },
  activities: { orderBy: { sortOrder: "asc" as const } },
  transfers: { orderBy: { sortOrder: "asc" as const } },
  visas: { orderBy: { sortOrder: "asc" as const } },
  insurances: { orderBy: { sortOrder: "asc" as const } },
  costSheet: { orderBy: { sortOrder: "asc" as const } },
  customerPayments: { orderBy: { paymentDate: "desc" as const } },
  supplierPayments: { orderBy: { paymentDate: "desc" as const } },
  timeline: { orderBy: { createdDate: "desc" as const } },
  notes: { orderBy: { createdDate: "desc" as const } },
};

/** Kept under its old name (imported in several route/service files) — now just the shared
 * trackingCode formatter. Callers should pass the booking's *lead's* seq, not its own. */
export const bookingCode = trackingCode;

export interface ListQuery {
  search?: string;
  page?: number;
  pageSize?: number;
  filter?: Prisma.BookingWhereInput;
}

/** Matches by customer name/mobile as before, plus the shared 6-digit tracking code (the
 * booking's Lead's own seq) — since every Quotation/Booking tied to that Lead shares the same
 * code, this alone finds every booking belonging to that customer's journey. */
export function bookingSearchOr(search: string): Prisma.BookingWhereInput[] {
  const or: Prisma.BookingWhereInput[] = [
    { lead: { customerName: { contains: search, mode: "insensitive" } } },
    { lead: { mobile: { contains: search, mode: "insensitive" } } },
  ];
  const leadSeq = parseTrackingCode(search);
  if (leadSeq !== null) or.push({ lead: { seq: leadSeq } });
  return or;
}

/** Admin sees every Booking; everyone else only the ones where they're the bookingExecutive, the customerSupport, or the Sales Executive on the linked Quotation. */
export function bookingVisibilityScope(viewer: Viewer): Prisma.BookingWhereInput {
  return viewer.isAdmin
    ? {}
    : {
        OR: [
          { bookingExecutiveId: viewer.id },
          { customerSupportId: viewer.id },
          { quotation: { salesExecutiveId: viewer.id } },
        ],
      };
}

/** Existence + ownership probe — throws 404 whether the Booking doesn't exist or isn't visible to this viewer. Used by the main Booking routes and every sub-resource route (flights/hotels/payments/etc.) before they touch booking-scoped data. */
export async function requireBookingAccess(id: string, viewer: Viewer) {
  const booking = await prisma.booking.findFirst({ where: { id, isDeleted: false, ...bookingVisibilityScope(viewer) } });
  if (!booking) throw new ApiError(404, "Booking not found");
  return booking;
}

export async function listBookings(query: ListQuery = {}, viewer: Viewer) {
  const { search = "", page = 1, pageSize = 10, filter = {} } = query;
  // Scope and search are both OR-groups, so they're combined under AND — spreading/assigning
  // `OR` directly would let the search overwrite the visibility scope.
  const and: Prisma.BookingWhereInput[] = [bookingVisibilityScope(viewer)];
  if (search.trim()) and.push({ OR: bookingSearchOr(search.trim()) });
  const where: Prisma.BookingWhereInput = { isDeleted: false, ...filter, AND: and };

  const total = await prisma.booking.count({ where });
  const items = await prisma.booking.findMany({
    where,
    include: BOOKING_INCLUDE,
    orderBy: { createdDate: "desc" },
    skip: (page - 1) * pageSize,
    take: pageSize,
  });

  return { items, total, page, pageSize } satisfies Paginated<(typeof items)[number]>;
}

export async function getBooking(id: string) {
  return prisma.booking.findUnique({ where: { id }, include: BOOKING_INCLUDE });
}

/** Same full shape as getBooking, but scoped to a logged-in customer's own booking (matched by
 * their Lead's email, same statuses the customer account area already exposes) — used by every
 * self-service booking route/document under /api/customer/bookings/[id]/**. Returns null rather
 * than throwing so callers can 404 with their own message. */
export async function getCustomerOwnedBooking(id: string, email: string) {
  return prisma.booking.findFirst({
    where: {
      id,
      isDeleted: false,
      status: { in: ["Booked", "OnTrip", "Completed", "Cancelled"] },
      lead: { email: { equals: email, mode: "insensitive" } },
    },
    include: BOOKING_INCLUDE,
  });
}

/** Strips the margin/internal-ops fields (DMC Communication, Supplier Invoice, Cost Sheet) from a
 * Booking payload before it reaches a viewer without BookingsMaster — the "Bookings" module alone
 * only grants the operational booking workspace, not cost/margin visibility. */
export function redactMasterFields<T extends Record<string, unknown>>(booking: T): T {
  return {
    ...booking,
    dmcName: null,
    dmcEmailSentDate: null,
    dmcResponse: null,
    dmcRemarks: null,
    supplierTrackId: null,
    supplierInvoiceAmount: null,
    supplierPaymentDueDate: null,
    supplierInvoiceUrl: null,
    supplierOtherDocumentUrl: null,
    supplierNotes: null,
    supplierPayments: [],
    costSheet: [],
  };
}

type PricedBooking = { totalAmount: number; quotation: (QuotationPricingInput & Record<string, unknown>) | null };

/** The one shape every admin Booking response goes out in. Deal Price is computed here, server-side,
 * so the booking screen never needs the quotation's marginPercent to show it — which lets a viewer
 * without BookingsMaster get the booking with marginPercent removed along with the other master fields. */
export function toAdminBookingResponse<T extends PricedBooking>(booking: T, canViewMaster: boolean) {
  const dealPrice = bookingTotalPrice(booking);
  if (canViewMaster) return { ...booking, dealPrice };
  const redacted = redactMasterFields(booking);
  if (!redacted.quotation) return { ...redacted, dealPrice };
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- destructured only to drop it from the payload
  const { marginPercent, ...quotation } = redacted.quotation;
  return { ...redacted, quotation, dealPrice };
}

interface BookingInput {
  leadId: string;
  quotationId?: string | null;
  destinationId: string;
  travelDate?: string | null;
  adults?: number;
  children?: number;
  infants?: number;
  bookingExecutiveId?: string | null;
  customerSupportId?: string | null;
  totalAmount: number;
  remarks?: string | null;
  supplierTrackId?: string | null;
  supplierInvoiceAmount?: number | null;
  supplierPaymentDueDate?: string | null;
  supplierInvoiceUrl?: string | null;
  supplierOtherDocumentUrl?: string | null;
  supplierNotes?: string | null;
}

/** The baseline a booking is compared against to detect later quotation edits: the hash (what changed?)
 * plus the content snapshot (what *was* it?) — both cleared when there's no quotation to track. */
function syncBaseline(q: QuotationSyncSource | null) {
  return q
    ? { quotationSyncHash: quotationSyncHash(q), quotationSyncSnapshot: quotationSyncSnapshot(q) as unknown as Prisma.InputJsonValue }
    : { quotationSyncHash: null, quotationSyncSnapshot: Prisma.DbNull };
}

/** Baseline for the quotation as it stands right now. */
async function currentQuotationBaseline(db: Pick<Tx, "quotation"> | typeof prisma, quotationId: string | null | undefined) {
  if (!quotationId) return syncBaseline(null);
  const q = await db.quotation.findFirst({ where: { id: quotationId, isDeleted: false }, include: { items: { orderBy: { sortOrder: "asc" } } } });
  return syncBaseline(q);
}

export async function createBooking(input: BookingInput) {
  return prisma.$transaction(async (tx) => {
    const booking = await tx.booking.create({
      data: {
        leadId: input.leadId,
        quotationId: input.quotationId || null,
        ...(await currentQuotationBaseline(tx, input.quotationId)),
        destinationId: input.destinationId,
        travelDate: input.travelDate ? new Date(input.travelDate) : null,
        adults: input.adults ?? 1,
        children: input.children ?? 0,
        infants: input.infants ?? 0,
        bookingExecutiveId: input.bookingExecutiveId || null,
        customerSupportId: input.customerSupportId || null,
        totalAmount: input.totalAmount,
        remarks: input.remarks,
        supplierTrackId: input.supplierTrackId,
        supplierInvoiceAmount: input.supplierInvoiceAmount,
        supplierPaymentDueDate: input.supplierPaymentDueDate ? new Date(input.supplierPaymentDueDate) : null,
        supplierInvoiceUrl: input.supplierInvoiceUrl,
        supplierOtherDocumentUrl: input.supplierOtherDocumentUrl,
        supplierNotes: input.supplierNotes,
      },
    });
    await logTimeline(tx, booking.id, "Booking created");
    // Plain scalar row, not the full 13-relation BOOKING_INCLUDE — both callers (BookingForm,
    // the quotation-to-booking conversion) only read the new booking's id; the detail page they
    // navigate to next fetches the full record itself, so re-fetching it here was pure overhead.
    return booking;
  });
}

export async function updateBooking(id: string, input: Partial<BookingInput>) {
  // Only re-baseline when the booking is pointed at a *different* quotation — the details form re-sends
  // the current quotationId on every save, and that must not silently dismiss a pending "quotation changed" prompt.
  let relinked: ReturnType<typeof syncBaseline> | null = null;
  if (input.quotationId !== undefined) {
    const current = await prisma.booking.findUnique({ where: { id }, select: { quotationId: true } });
    if ((input.quotationId || null) !== (current?.quotationId ?? null)) {
      relinked = await currentQuotationBaseline(prisma, input.quotationId);
    }
  }
  return prisma.booking.update({
    where: { id },
    data: {
      ...relinked,
      ...(input.quotationId !== undefined && { quotationId: input.quotationId || null }),
      ...(input.destinationId !== undefined && { destinationId: input.destinationId }),
      ...(input.travelDate !== undefined && { travelDate: input.travelDate ? new Date(input.travelDate) : null }),
      ...(input.adults !== undefined && { adults: input.adults }),
      ...(input.children !== undefined && { children: input.children }),
      ...(input.infants !== undefined && { infants: input.infants }),
      ...(input.bookingExecutiveId !== undefined && { bookingExecutiveId: input.bookingExecutiveId || null }),
      ...(input.customerSupportId !== undefined && { customerSupportId: input.customerSupportId || null }),
      ...(input.totalAmount !== undefined && { totalAmount: input.totalAmount }),
      ...(input.remarks !== undefined && { remarks: input.remarks }),
      ...(input.supplierTrackId !== undefined && { supplierTrackId: input.supplierTrackId }),
      ...(input.supplierInvoiceAmount !== undefined && { supplierInvoiceAmount: input.supplierInvoiceAmount }),
      ...(input.supplierPaymentDueDate !== undefined && { supplierPaymentDueDate: input.supplierPaymentDueDate ? new Date(input.supplierPaymentDueDate) : null }),
      ...(input.supplierInvoiceUrl !== undefined && { supplierInvoiceUrl: input.supplierInvoiceUrl }),
      ...(input.supplierOtherDocumentUrl !== undefined && { supplierOtherDocumentUrl: input.supplierOtherDocumentUrl }),
      ...(input.supplierNotes !== undefined && { supplierNotes: input.supplierNotes }),
    },
    include: BOOKING_INCLUDE,
  });
}

export async function removeBooking(id: string) {
  return prisma.booking.update({ where: { id }, data: { isDeleted: true } });
}

export async function updateBookingStatus(id: string, status: BookingStatus) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.booking.findUniqueOrThrow({ where: { id } });
    const updated = await tx.booking.update({ where: { id }, data: { status } });
    if (current.status !== status) await logTimeline(tx, id, `Status changed from ${current.status} to ${status}`);
    return tx.booking.findUniqueOrThrow({ where: { id: updated.id }, include: BOOKING_INCLUDE });
  });
}

export async function updateDmcInfo(
  id: string,
  input: { dmcName?: string | null; dmcEmailSentDate?: string | null; dmcResponse?: string | null; dmcRemarks?: string | null },
) {
  return prisma.booking.update({
    where: { id },
    data: {
      dmcName: input.dmcName,
      dmcEmailSentDate: input.dmcEmailSentDate ? new Date(input.dmcEmailSentDate) : null,
      dmcResponse: input.dmcResponse,
      dmcRemarks: input.dmcRemarks,
    },
    include: BOOKING_INCLUDE,
  });
}

/** Appends a Customer Document — multiple files per type are allowed now (no more upsert-by-type). */
export async function addCustomerDocument(bookingId: string, type: BookingDocumentType, url: string, description?: string | null) {
  return prisma.$transaction(async (tx) => {
    const doc = await tx.bookingDocument.create({ data: { bookingId, type, url, description: description || null } });
    await logTimeline(tx, bookingId, `Document uploaded: ${type}`);
    return doc;
  });
}

export async function removeCustomerDocument(id: string) {
  return prisma.bookingDocument.delete({ where: { id } });
}

async function logTimeline(tx: Tx, bookingId: string, message: string) {
  await tx.bookingTimelineEvent.create({ data: { bookingId, message } });
}

export async function addBookingTimelineEvent(bookingId: string, message: string) {
  await prisma.bookingTimelineEvent.create({ data: { bookingId, message } });
}

export async function addBookingNote(bookingId: string, authorName: string, message: string) {
  return prisma.bookingNote.create({ data: { bookingId, authorName, message } });
}

/**
 * Reconciles the Cost Sheet against the six structured service tables — one entry per
 * service row (matched by sourceId), preserving whatever cost figures are already entered,
 * dropping entries whose source row was deleted. Same pattern as the Quotation Pricing
 * step's sourceId reconciliation (src/components/admin/quotation/QuotationBuilder.tsx).
 * Always runs inside the same transaction as whichever replace<Service> call triggered it.
 */
async function reconcileCostSheet(tx: Tx, bookingId: string) {
  // Sequential, not Promise.all — a transaction client holds a single DB connection,
  // so concurrent queries on it race/interleave instead of running in parallel.
  const flights = await tx.bookingFlight.findMany({ where: { bookingId } });
  const hotels = await tx.bookingHotel.findMany({ where: { bookingId } });
  const activities = await tx.bookingActivity.findMany({ where: { bookingId } });
  const transfers = await tx.bookingTransfer.findMany({ where: { bookingId } });
  const visas = await tx.bookingVisa.findMany({ where: { bookingId } });
  const insurances = await tx.bookingInsurance.findMany({ where: { bookingId } });
  const existing = await tx.bookingCostSheetEntry.findMany({ where: { bookingId } });

  const bySource = new Map(existing.map((e) => [e.sourceId, e]));

  const rows: { sourceId: string; serviceType: BookingServiceType; serviceName: string; supplierName: string }[] = [
    ...flights.map((f) => ({ sourceId: f.id, serviceType: "Flight" as const, serviceName: [f.airline, f.flightNumber].filter(Boolean).join(" ") || "Flight", supplierName: f.supplier })),
    ...hotels.map((h) => ({ sourceId: h.id, serviceType: "Hotel" as const, serviceName: h.hotelName || "Hotel", supplierName: h.supplier })),
    ...activities.map((a) => ({ sourceId: a.id, serviceType: "Activity" as const, serviceName: a.activityName || "Activity", supplierName: a.supplier })),
    ...transfers.map((t) => ({ sourceId: t.id, serviceType: "Transfer" as const, serviceName: t.transferType || "Transfer", supplierName: t.supplier })),
    ...visas.map((v) => ({ sourceId: v.id, serviceType: "Visa" as const, serviceName: [v.country, v.visaType].filter(Boolean).join(" ") || "Visa", supplierName: v.supplier })),
    ...insurances.map((i) => ({ sourceId: i.id, serviceType: "Insurance" as const, serviceName: i.insuranceCompany || "Insurance", supplierName: "" })),
  ];

  const liveSourceIds = new Set(rows.map((r) => r.sourceId));
  const staleIds = existing.filter((e) => !liveSourceIds.has(e.sourceId)).map((e) => e.id);
  if (staleIds.length > 0) {
    await tx.bookingCostSheetEntry.deleteMany({ where: { id: { in: staleIds } } });
  }

  for (const [i, row] of rows.entries()) {
    const current = bySource.get(row.sourceId);
    if (current) {
      await tx.bookingCostSheetEntry.update({
        where: { id: current.id },
        data: { serviceName: row.serviceName, supplierName: current.supplierName || row.supplierName, sortOrder: i },
      });
    } else {
      await tx.bookingCostSheetEntry.create({
        data: {
          bookingId,
          serviceType: row.serviceType,
          sourceId: row.sourceId,
          serviceName: row.serviceName,
          supplierName: row.supplierName,
          sortOrder: i,
        },
      });
    }
  }
}

/** Ids to keep — rows the client sent back unchanged/edited get their id preserved so Cost Sheet's sourceId links survive edits. */
function incomingIds(rows: { id?: string }[]): string[] {
  return rows.filter((r) => r.id).map((r) => r.id as string);
}

/** Passengers aren't cost-bearing, so unlike replaceFlights/Hotels/Activities/etc. this skips
 * reconcileCostSheet — it only touches the Cost Sheet's six structured service tables. */
export async function replacePassengers(bookingId: string, rows: BookingPassengerInput[]) {
  return prisma.$transaction(async (tx) => {
    const ids = incomingIds(rows);
    await tx.bookingPassenger.deleteMany({ where: ids.length > 0 ? { bookingId, id: { notIn: ids } } : { bookingId } });
    for (const [i, r] of rows.entries()) {
      const id = r.id ?? crypto.randomUUID();
      const data = {
        bookingId, sortOrder: i,
        paxType: r.paxType, name: r.name, age: r.age ?? null, gender: r.gender, contactNumber: r.contactNumber,
      };
      await tx.bookingPassenger.upsert({ where: { id }, update: data, create: { id, ...data } });
    }
    await logTimeline(tx, bookingId, `Passengers updated (${rows.length})`);
    return tx.booking.findUniqueOrThrow({ where: { id: bookingId }, include: BOOKING_INCLUDE });
  });
}

export async function replaceFlights(bookingId: string, rows: BookingFlightInput[]) {
  return prisma.$transaction(async (tx) => {
    const ids = incomingIds(rows);
    await tx.bookingFlight.deleteMany({ where: ids.length > 0 ? { bookingId, id: { notIn: ids } } : { bookingId } });
    for (const [i, r] of rows.entries()) {
      const id = r.id ?? crypto.randomUUID();
      const data = {
        bookingId, sortOrder: i,
        airline: r.airline, flightNumber: r.flightNumber, pnr: r.pnr, ticketNumber: r.ticketNumber,
        fromLocation: r.fromLocation, toLocation: r.toLocation, departureAt: r.departureAt ?? null, arrivalAt: r.arrivalAt ?? null,
        cabinClass: r.cabinClass, baggage: r.baggage, meal: r.meal, supplier: r.supplier,
        ticketUrl: r.ticketUrl ?? null, voucherUrl: r.voucherUrl ?? null,
      };
      await tx.bookingFlight.upsert({ where: { id }, update: data, create: { id, ...data } });
    }
    await logTimeline(tx, bookingId, `Flights updated (${rows.length} leg${rows.length === 1 ? "" : "s"})`);
    await reconcileCostSheet(tx, bookingId);
    return tx.booking.findUniqueOrThrow({ where: { id: bookingId }, include: BOOKING_INCLUDE });
  });
}

export async function replaceHotels(bookingId: string, rows: BookingHotelInput[]) {
  return prisma.$transaction(async (tx) => {
    const ids = incomingIds(rows);
    await tx.bookingHotel.deleteMany({ where: ids.length > 0 ? { bookingId, id: { notIn: ids } } : { bookingId } });
    for (const [i, r] of rows.entries()) {
      const id = r.id ?? crypto.randomUUID();
      const data = {
        bookingId, sortOrder: i,
        hotelName: r.hotelName, hotelCategory: r.hotelCategory, checkIn: r.checkIn ?? null, checkOut: r.checkOut ?? null,
        nights: r.nights, rooms: r.rooms, roomCategory: r.roomCategory, roomType: r.roomType, mealPlan: r.mealPlan,
        occupancy: r.occupancy, amenities: r.amenities, hotelAddress: r.hotelAddress, googleMapLink: r.googleMapLink ?? null,
        hotelContactNumber: r.hotelContactNumber, supplier: r.supplier, voucherUrl: r.voucherUrl ?? null,
        bookedCurrency: r.bookedCurrency,
        paymentMode: r.paymentMode, bookingDate: r.bookingDate ?? null, bookingPnr: r.bookingPnr, updatedBy: r.updatedBy,
      };
      await tx.bookingHotel.upsert({ where: { id }, update: data, create: { id, ...data } });
    }
    await logTimeline(tx, bookingId, `Hotels updated (${rows.length})`);
    await reconcileCostSheet(tx, bookingId);
    return tx.booking.findUniqueOrThrow({ where: { id: bookingId }, include: BOOKING_INCLUDE });
  });
}

export async function replaceActivities(bookingId: string, rows: BookingActivityInput[]) {
  return prisma.$transaction(async (tx) => {
    const ids = incomingIds(rows);
    await tx.bookingActivity.deleteMany({ where: ids.length > 0 ? { bookingId, id: { notIn: ids } } : { bookingId } });
    for (const [i, r] of rows.entries()) {
      const id = r.id ?? crypto.randomUUID();
      const data = {
        bookingId, sortOrder: i,
        activityName: r.activityName, activityDate: r.activityDate ?? null, activityTime: r.activityTime, duration: r.duration,
        tourType: r.tourType, pickupIncluded: r.pickupIncluded, pickupTime: r.pickupTime, pax: r.pax,
        supplier: r.supplier, voucherUrl: r.voucherUrl ?? null, invoiceUrl: r.invoiceUrl ?? null,
        bookedCurrency: r.bookedCurrency,
        paymentMode: r.paymentMode, bookingDate: r.bookingDate ?? null, bookingPnr: r.bookingPnr, updatedBy: r.updatedBy,
      };
      await tx.bookingActivity.upsert({ where: { id }, update: data, create: { id, ...data } });
    }
    await logTimeline(tx, bookingId, `Activities updated (${rows.length})`);
    await reconcileCostSheet(tx, bookingId);
    return tx.booking.findUniqueOrThrow({ where: { id: bookingId }, include: BOOKING_INCLUDE });
  });
}

export async function replaceTransfers(bookingId: string, rows: BookingTransferInput[]) {
  return prisma.$transaction(async (tx) => {
    const ids = incomingIds(rows);
    await tx.bookingTransfer.deleteMany({ where: ids.length > 0 ? { bookingId, id: { notIn: ids } } : { bookingId } });
    for (const [i, r] of rows.entries()) {
      const id = r.id ?? crypto.randomUUID();
      const data = {
        bookingId, sortOrder: i,
        transferType: r.transferType, vehicleType: r.vehicleType, mode: r.mode, pickupAt: r.pickupAt ?? null,
        pickupLocation: r.pickupLocation, dropLocation: r.dropLocation, driverName: r.driverName, driverMobile: r.driverMobile,
        vehicleNumber: r.vehicleNumber, supplier: r.supplier, voucherUrl: r.voucherUrl ?? null, invoiceUrl: r.invoiceUrl ?? null,
        bookedCurrency: r.bookedCurrency,
        paymentMode: r.paymentMode, bookingDate: r.bookingDate ?? null, bookingPnr: r.bookingPnr, updatedBy: r.updatedBy,
      };
      await tx.bookingTransfer.upsert({ where: { id }, update: data, create: { id, ...data } });
    }
    await logTimeline(tx, bookingId, `Transfers updated (${rows.length})`);
    await reconcileCostSheet(tx, bookingId);
    return tx.booking.findUniqueOrThrow({ where: { id: bookingId }, include: BOOKING_INCLUDE });
  });
}

export async function replaceVisas(bookingId: string, rows: BookingVisaInput[]) {
  return prisma.$transaction(async (tx) => {
    const ids = incomingIds(rows);
    await tx.bookingVisa.deleteMany({ where: ids.length > 0 ? { bookingId, id: { notIn: ids } } : { bookingId } });
    for (const [i, r] of rows.entries()) {
      const id = r.id ?? crypto.randomUUID();
      const data = {
        bookingId, sortOrder: i,
        country: r.country, visaType: r.visaType, visaNumber: r.visaNumber, applicationDate: r.applicationDate ?? null,
        issueDate: r.issueDate ?? null, expiryDate: r.expiryDate ?? null, status: r.status, supplier: r.supplier,
        visaCopyUrl: r.visaCopyUrl ?? null,
      };
      await tx.bookingVisa.upsert({ where: { id }, update: data, create: { id, ...data } });
    }
    await logTimeline(tx, bookingId, `Visas updated (${rows.length})`);
    await reconcileCostSheet(tx, bookingId);
    return tx.booking.findUniqueOrThrow({ where: { id: bookingId }, include: BOOKING_INCLUDE });
  });
}

export async function replaceInsurances(bookingId: string, rows: BookingInsuranceInput[]) {
  return prisma.$transaction(async (tx) => {
    const ids = incomingIds(rows);
    await tx.bookingInsurance.deleteMany({ where: ids.length > 0 ? { bookingId, id: { notIn: ids } } : { bookingId } });
    for (const [i, r] of rows.entries()) {
      const id = r.id ?? crypto.randomUUID();
      const data = {
        bookingId, sortOrder: i,
        insuranceCompany: r.insuranceCompany, policyNumber: r.policyNumber, planName: r.planName, coverageAmount: r.coverageAmount,
        travelStartDate: r.travelStartDate ?? null, travelEndDate: r.travelEndDate ?? null, policyPdfUrl: r.policyPdfUrl ?? null,
      };
      await tx.bookingInsurance.upsert({ where: { id }, update: data, create: { id, ...data } });
    }
    await logTimeline(tx, bookingId, `Insurance updated (${rows.length})`);
    await reconcileCostSheet(tx, bookingId);
    return tx.booking.findUniqueOrThrow({ where: { id: bookingId }, include: BOOKING_INCLUDE });
  });
}

interface CostSheetPatch {
  id: string;
  supplierName?: string;
  bookingCost?: number;
  settlementCost?: number;
  sellingPrice?: number;
  status?: "Pending" | "Confirmed" | "Invoiced" | "Settled";
  remarks?: string | null;
}

/** Cost Sheet rows are never created/deleted directly by the user — only their cost figures are edited; reconcileCostSheet owns row lifecycle. */
export async function saveCostSheet(bookingId: string, rows: CostSheetPatch[]) {
  return prisma.$transaction(async (tx) => {
    for (const row of rows) {
      await tx.bookingCostSheetEntry.update({
        where: { id: row.id },
        data: {
          ...(row.supplierName !== undefined && { supplierName: row.supplierName }),
          ...(row.bookingCost !== undefined && { bookingCost: row.bookingCost }),
          ...(row.settlementCost !== undefined && { settlementCost: row.settlementCost }),
          ...(row.sellingPrice !== undefined && { sellingPrice: row.sellingPrice }),
          ...(row.status !== undefined && { status: row.status }),
          ...(row.remarks !== undefined && { remarks: row.remarks }),
        },
      });
    }
    return tx.booking.findUniqueOrThrow({ where: { id: bookingId }, include: BOOKING_INCLUDE });
  });
}

const formatRupees = (n: number) => `₹${new Intl.NumberFormat("en-IN").format(Math.round(n))}`;

export async function addCustomerPayment(bookingId: string, input: CustomerPaymentInput) {
  return prisma.$transaction(async (tx) => {
    // Server-side cap: payments received can never exceed the booking's total price.
    const booking = await tx.booking.findUnique({
      where: { id: bookingId },
      select: {
        totalAmount: true,
        quotation: { select: { marginPercent: true, gstPercent: true, items: { select: { qty: true, cost: true } } } },
        customerPayments: { select: { amount: true } },
      },
    });
    if (!booking) throw new ApiError(404, "Booking not found");
    const totalPrice = bookingTotalPrice(booking);
    if (totalPrice !== null) {
      const received = booking.customerPayments.reduce((sum, p) => sum + p.amount, 0);
      if (received + input.amount > totalPrice) {
        throw new ApiError(
          400,
          `Payment exceeds the total price — total ${formatRupees(totalPrice)}, already received ${formatRupees(received)}, remaining ${formatRupees(Math.max(0, totalPrice - received))}`,
        );
      }
    }

    const payment = await tx.bookingCustomerPayment.create({
      data: {
        bookingId,
        paymentDate: input.paymentDate,
        paymentMode: input.paymentMode,
        amount: input.amount,
        transactionReference: input.transactionReference,
        referenceImageUrl: input.referenceImageUrl,
        remarks: input.remarks,
      },
    });
    await logTimeline(tx, bookingId, `Customer payment received: ₹${input.amount}`);
    return payment;
  });
}

export async function removeCustomerPayment(bookingId: string, paymentId: string) {
  return prisma.$transaction(async (tx) => {
    // Scoped to the booking so an id from another booking can't be deleted through this one.
    const payment = await tx.bookingCustomerPayment.findFirst({ where: { id: paymentId, bookingId } });
    if (!payment) throw new ApiError(404, "Payment not found");
    await tx.bookingCustomerPayment.delete({ where: { id: paymentId } });
    await logTimeline(tx, bookingId, `Customer payment removed: ${formatRupees(payment.amount)}`);
  });
}

export async function addSupplierPayment(bookingId: string, input: SupplierPaymentInput) {
  return prisma.$transaction(async (tx) => {
    // Server-side cap: payments to suppliers can never exceed the Supplier Invoice Amount
    // (Overview → Supplier Invoice). No invoice amount recorded yet → nothing to cap against.
    const booking = await tx.booking.findUnique({
      where: { id: bookingId },
      select: { supplierInvoiceAmount: true, supplierPayments: { select: { amount: true } } },
    });
    if (!booking) throw new ApiError(404, "Booking not found");
    const invoiceAmount = booking.supplierInvoiceAmount ?? 0;
    if (invoiceAmount > 0) {
      const paid = booking.supplierPayments.reduce((sum, p) => sum + p.amount, 0);
      if (paid + input.amount > invoiceAmount) {
        throw new ApiError(
          400,
          `Payment exceeds the supplier invoice amount — invoice ${formatRupees(invoiceAmount)}, already paid ${formatRupees(paid)}, remaining ${formatRupees(Math.max(0, invoiceAmount - paid))}`,
        );
      }
    }

    const payment = await tx.bookingSupplierPayment.create({
      data: {
        bookingId,
        supplierName: input.supplierName,
        paymentDate: input.paymentDate,
        amount: input.amount,
        paymentMode: input.paymentMode,
        transactionReference: input.transactionReference,
        referenceImageUrl: input.referenceImageUrl,
        settlementStatus: input.settlementStatus,
      },
    });
    await logTimeline(tx, bookingId, `Supplier payment made to ${input.supplierName}: ₹${input.amount}`);
    return payment;
  });
}

export async function removeSupplierPayment(bookingId: string, paymentId: string) {
  return prisma.$transaction(async (tx) => {
    // Scoped to the booking so an id from another booking can't be deleted through this one.
    const payment = await tx.bookingSupplierPayment.findFirst({ where: { id: paymentId, bookingId } });
    if (!payment) throw new ApiError(404, "Payment not found");
    await tx.bookingSupplierPayment.delete({ where: { id: paymentId } });
    await logTimeline(tx, bookingId, `Supplier payment removed (${payment.supplierName}): ${formatRupees(payment.amount)}`);
  });
}

export interface SupplierPaymentDueNotification {
  bookingId: string;
  bookingCode: string;
  customerName: string;
  destinationName: string;
  supplierPaymentDueDate: string;
  /** Negative = overdue by that many days, 0 = due today, positive = due in that many days. */
  daysUntilDue: number;
  amountOwed: number;
  amountPaid: number;
  balanceDue: number;
}

/** Admin-only alert list: bookings whose Supplier Payment Due Date is within the next 3 days or
 * has already passed, and whose Supplier Invoice Amount isn't yet fully paid off per the Supplier
 * Payments ledger — same "owed vs. paid" comparison addSupplierPayment caps against. A booking
 * with no invoice amount recorded yet keeps alerting (nothing to compare against means it can't
 * be "fully paid"), same as it always shows the full deal price as unrecovered cost elsewhere.
 * Clears the moment the ledger catches up, or the due date/invoice is removed — never persisted,
 * always computed live off the current data. */
export async function listSupplierPaymentsDue(): Promise<SupplierPaymentDueNotification[]> {
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const cutoff = new Date(todayUtc + 3 * 24 * 60 * 60 * 1000);

  const rows = await prisma.booking.findMany({
    where: {
      isDeleted: false,
      status: { not: "Cancelled" },
      supplierPaymentDueDate: { not: null, lte: cutoff },
    },
    select: {
      id: true,
      supplierPaymentDueDate: true,
      supplierInvoiceAmount: true,
      lead: { select: { customerName: true, seq: true } },
      destination: { select: { name: true } },
      supplierPayments: { select: { amount: true } },
    },
    orderBy: { supplierPaymentDueDate: "asc" },
  });

  return rows
    .map((b) => {
      const dueDate = b.supplierPaymentDueDate as Date;
      const dueUtc = Date.UTC(dueDate.getUTCFullYear(), dueDate.getUTCMonth(), dueDate.getUTCDate());
      const amountOwed = b.supplierInvoiceAmount ?? 0;
      const amountPaid = b.supplierPayments.reduce((sum, p) => sum + p.amount, 0);
      return {
        bookingId: b.id,
        bookingCode: bookingCode(b.lead.seq),
        customerName: b.lead.customerName,
        destinationName: b.destination.name,
        supplierPaymentDueDate: dueDate.toISOString(),
        daysUntilDue: Math.round((dueUtc - todayUtc) / (24 * 60 * 60 * 1000)),
        amountOwed,
        amountPaid,
        balanceDue: Math.max(0, amountOwed - amountPaid),
        fullyPaid: amountOwed > 0 && amountPaid >= amountOwed,
      };
    })
    .filter((n) => !n.fullyPaid)
    .map(({ fullyPaid: _fullyPaid, ...n }) => n);
}

export interface CustomerDepartureDueNotification {
  bookingId: string;
  bookingCode: string;
  customerName: string;
  destinationName: string;
  travelDate: string;
  tripEndDate: string;
  /** Negative once the trip has started (days since departure); 0 = departs today; positive = departs in that many days. */
  daysUntilDeparture: number;
  /** True once today falls between departure and the trip's end date, inclusive. */
  onTrip: boolean;
  statusLabel: string;
}

/** Bookings whose departure is within the next 3 days or already under way, shown through the
 * trip's own end date (departure + hotel stays — the same date range buildTripReceiptData derives
 * for the Payment Receipt/Travel Voucher's trip summary). Excludes Cancelled and Completed
 * bookings outright; a booking left open past its actual end date (status never updated) still
 * drops off once the date range itself has passed — never persisted, always computed live. */
export async function listCustomerDeparturesDue(): Promise<CustomerDepartureDueNotification[]> {
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const cutoff = new Date(todayUtc + 3 * 24 * 60 * 60 * 1000);
  const DAY_MS = 24 * 60 * 60 * 1000;
  const utcDay = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());

  const rows = await prisma.booking.findMany({
    where: {
      isDeleted: false,
      status: { notIn: ["Cancelled", "Completed"] },
      travelDate: { not: null, lte: cutoff },
    },
    select: {
      id: true,
      travelDate: true,
      lead: { select: { customerName: true, seq: true } },
      destination: { select: { name: true } },
      hotels: { select: { checkIn: true, checkOut: true } },
      quotation: { select: { nights: true } },
    },
    orderBy: { travelDate: "asc" },
  });

  return rows
    .map((b) => {
      const travelDate = b.travelDate as Date;
      const knownDates = [
        utcDay(travelDate),
        ...b.hotels.flatMap((h) => [h.checkIn, h.checkOut].filter((d): d is Date => !!d).map(utcDay)),
      ];
      const tripStartUtc = Math.min(...knownDates);
      // Quotation's trip length counted from the start — same rule as buildTripReceiptData.
      const tripEndUtc = Math.max(...knownDates, tripStartUtc + (b.quotation?.nights ?? 0) * DAY_MS);
      const daysUntilDeparture = Math.round((tripStartUtc - todayUtc) / DAY_MS);
      const daysUntilEnd = Math.round((tripEndUtc - todayUtc) / DAY_MS);
      const onTrip = todayUtc >= tripStartUtc && todayUtc <= tripEndUtc;
      const statusLabel = onTrip
        ? daysUntilEnd <= 0
          ? "On trip · ends today"
          : `On trip · ends in ${daysUntilEnd} day${daysUntilEnd === 1 ? "" : "s"}`
        : daysUntilDeparture === 0
          ? "Departing today"
          : `Departs in ${daysUntilDeparture} day${daysUntilDeparture === 1 ? "" : "s"}`;
      return {
        bookingId: b.id,
        bookingCode: bookingCode(b.lead.seq),
        customerName: b.lead.customerName,
        destinationName: b.destination.name,
        travelDate: travelDate.toISOString(),
        tripEndDate: new Date(tripEndUtc).toISOString(),
        daysUntilDeparture,
        onTrip,
        statusLabel,
        tripOver: todayUtc > tripEndUtc,
      };
    })
    .filter((n) => !n.tripOver)
    .map(({ tripOver: _tripOver, ...n }) => n);
}

/** Called when a Lead is marked Won — creates the Booking automatically, per the spec's "most bookings arrive via the Won trigger." */
export async function createBookingFromWonLead(
  tx: Prisma.TransactionClient,
  lead: { id: string; destinationId: string; travelDate: Date | null },
) {
  const latestQuotation = await tx.quotation.findFirst({
    where: { leadId: lead.id, isDeleted: false },
    orderBy: { createdDate: "desc" },
    include: { items: { orderBy: { sortOrder: "asc" } } },
  });

  const booking = await tx.booking.create({
    data: {
      leadId: lead.id,
      quotationId: latestQuotation?.id ?? null,
      ...syncBaseline(latestQuotation),
      destinationId: lead.destinationId,
      travelDate: lead.travelDate,
    },
  });
  await logTimeline(tx, booking.id, "Booking created automatically from Won lead");
  return booking;
}

/**
 * Whether the linked Quotation was edited since the booking last synced to it, and what changed.
 * - No baseline hash yet (predates change tracking): baselined to the quotation as it is now, not flagged.
 * - Unchanged but no snapshot yet (synced before snapshots existed): snapshot stored now, so the next
 *   change can be itemised.
 * - Changed: the itemised list, with margin/cost lines removed unless the viewer has BookingsMaster.
 *   null when there's no snapshot to compare against (the change happened before snapshots existed).
 */
async function getQuotationChangeStatus(
  booking: {
    id: string;
    quotationId: string | null;
    quotationSyncHash: string | null;
    quotationSyncSnapshot: Prisma.JsonValue | null;
    quotation: QuotationSyncSource | null;
  },
  canViewMaster: boolean,
): Promise<QuotationChangeStatus> {
  if (!booking.quotationId || !booking.quotation) return { quotationChanged: false };
  const current = syncBaseline(booking.quotation);
  if (!booking.quotationSyncHash) {
    await prisma.booking.updateMany({ where: { id: booking.id, quotationSyncHash: null }, data: current });
    return { quotationChanged: false };
  }
  if (current.quotationSyncHash === booking.quotationSyncHash) {
    if (!booking.quotationSyncSnapshot) {
      await prisma.booking.updateMany({
        where: { id: booking.id, quotationSyncHash: booking.quotationSyncHash, quotationSyncSnapshot: { equals: Prisma.DbNull } },
        data: { quotationSyncSnapshot: current.quotationSyncSnapshot },
      });
    }
    return { quotationChanged: false };
  }

  let lines: QuotationChangeLine[] | null = null;
  if (booking.quotationSyncSnapshot) {
    lines = diffQuotationSnapshots(booking.quotationSyncSnapshot as unknown as QuotationSyncSnapshot, quotationSyncSnapshot(booking.quotation));
    // The hash also covers descriptions, images and notes on hotels/activities/transfers, which aren't itemised.
    if (lines.length === 0) lines = [{ section: "Other", text: "Descriptions, images or notes were updated" }];
  }
  return { quotationChanged: true, quotationChanges: redactQuotationChanges(lines, canViewMaster) };
}

/** Change status for one booking — used by the booking GET and the detail page's focus re-check. Loads
 * only what the comparison needs (the snapshot is omitted from every other booking query). */
export async function getQuotationChangeStatusById(id: string, canViewMaster: boolean) {
  const booking = await prisma.booking.findUnique({
    where: { id },
    select: {
      id: true,
      quotationId: true,
      quotationSyncHash: true,
      quotationSyncSnapshot: true,
      quotation: { include: { items: { orderBy: { sortOrder: "asc" } } } },
    },
  });
  if (!booking) throw new ApiError(404, "Booking not found");
  return getQuotationChangeStatus(booking, canViewMaster);
}

const toDate = (v: string | null | undefined) => {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

/**
 * Answers the "quotation changed" prompt. "refresh" pulls the quotation's current trip details and its
 * hotel/activity/transfer rows into the booking; "keep" leaves the booking untouched. Either way the
 * booking is re-baselined so the prompt only returns after the quotation changes again.
 *
 * Refresh overwrites only quotation-sourced fields on rows it already copied (matched by id) and adds
 * rows new to the quotation — supplier, PNR, voucher, cost and other operations data are never touched,
 * and rows removed from the quotation are left in place (they can't be told apart from rows added by hand).
 */
export async function resolveQuotationChange(id: string, action: "refresh" | "keep") {
  return prisma.$transaction(async (tx) => {
    const booking = await tx.booking.findUniqueOrThrow({
      where: { id },
      include: { quotation: { include: { items: { orderBy: { sortOrder: "asc" } } } } },
    });
    const q = booking.quotation;
    if (!q || q.isDeleted) throw new ApiError(400, "This booking has no linked quotation");

    if (action === "refresh") {
      const departure = q.departureDate ?? q.travelDate;
      await tx.booking.update({
        where: { id },
        data: { ...(departure && { travelDate: departure }), adults: q.adults, children: q.children, infants: q.infants },
      });

      const hotels = (Array.isArray(q.hotelOptions) ? (q.hotelOptions as unknown as QuotationHotelOptionGroup[]) : []).flatMap((g) => g.hotels ?? []);
      const activities = Array.isArray(q.activities) ? (q.activities as unknown as QuotationActivityItem[]) : [];
      const transfers = Array.isArray(q.transfers) ? (q.transfers as unknown as QuotationTransferItem[]) : [];

      // Quotation row ids double as the booking row ids (that's how the Cost Sheet ties back to quotation
      // costs), so a row that already exists under another booking can't be created here — it's skipped.
      const owners = (rows: { id: string; bookingId: string }[]) => new Map(rows.map((r) => [r.id, r.bookingId]));

      const hotelOwners = owners(await tx.bookingHotel.findMany({ where: { id: { in: hotels.map((h) => h.id) } }, select: { id: true, bookingId: true } }));
      let hotelOrder = await tx.bookingHotel.count({ where: { bookingId: id } });
      for (const h of hotels) {
        const data = {
          hotelName: h.hotelName, hotelCategory: h.category ?? "", checkIn: toDate(h.checkIn), checkOut: toDate(h.checkOut),
          nights: h.nights, rooms: h.rooms, roomType: h.roomType, mealPlan: h.mealPlan, amenities: h.amenities ?? [], googleMapLink: h.googleMapUrl ?? null,
        };
        const owner = hotelOwners.get(h.id);
        if (owner === id) await tx.bookingHotel.update({ where: { id: h.id }, data });
        else if (!owner) await tx.bookingHotel.create({ data: { id: h.id, bookingId: id, sortOrder: hotelOrder++, ...data } });
      }

      const activityOwners = owners(await tx.bookingActivity.findMany({ where: { id: { in: activities.map((a) => a.id) } }, select: { id: true, bookingId: true } }));
      let activityOrder = await tx.bookingActivity.count({ where: { bookingId: id } });
      for (const a of activities) {
        const data = { activityName: a.name, activityDate: toDate(a.activityDate), activityTime: a.activityTime, duration: a.duration, pickupTime: a.reportingTime, pax: a.pax || 1 };
        const owner = activityOwners.get(a.id);
        if (owner === id) await tx.bookingActivity.update({ where: { id: a.id }, data });
        else if (!owner) await tx.bookingActivity.create({ data: { id: a.id, bookingId: id, sortOrder: activityOrder++, ...data } });
      }

      const transferOwners = owners(await tx.bookingTransfer.findMany({ where: { id: { in: transfers.map((t) => t.id) } }, select: { id: true, bookingId: true } }));
      let transferOrder = await tx.bookingTransfer.count({ where: { bookingId: id } });
      for (const t of transfers) {
        const data = { transferType: t.name, vehicleType: t.vehicleType, mode: t.mode, pickupLocation: t.pickupLocation, dropLocation: t.dropLocation };
        const owner = transferOwners.get(t.id);
        if (owner === id) await tx.bookingTransfer.update({ where: { id: t.id }, data });
        else if (!owner) await tx.bookingTransfer.create({ data: { id: t.id, bookingId: id, sortOrder: transferOrder++, ...data } });
      }

      await reconcileCostSheet(tx, id);
      await logTimeline(tx, id, "Booking refreshed from the updated quotation");
    } else {
      await logTimeline(tx, id, "Quotation changes reviewed — booking kept as-is");
    }

    await tx.booking.update({ where: { id }, data: syncBaseline(q) });
    return { quotationChanged: false };
  }, { timeout: 20000 });
}
