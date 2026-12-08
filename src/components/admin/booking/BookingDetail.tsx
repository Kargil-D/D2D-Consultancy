"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  FileDown, Mail, Link as LinkIcon, ExternalLink, Save, Download,
  Wallet, Plane, BedDouble, Ticket, ArrowRightLeft, Stamp, ShieldCheck,
  CreditCard, Banknote, FolderOpen, MessageCircle, History, Users, Phone, Lock, Unlock,
} from "lucide-react";
import { tripLengthFromDates } from "@/utils/dateRange";
import { Field, inputCls, selectCls, textareaCls } from "@/components/admin/ui/Field";
import DateInput from "@/components/admin/ui/DateInput";
import { useToast } from "@/components/admin/ui/Toast";
import LoadingOverlay from "@/components/admin/ui/LoadingOverlay";
import ConfirmModal from "@/components/admin/ui/ConfirmModal";
import BookingStatusStepper from "@/components/admin/booking/BookingStatusStepper";
import BookingFlightsEditor from "@/components/admin/booking/BookingFlightsEditor";
import BookingHotelsEditor, { type HotelQuotationMeta } from "@/components/admin/booking/BookingHotelsEditor";
import BookingActivitiesEditor, { type ActivityQuotationMeta } from "@/components/admin/booking/BookingActivitiesEditor";
import BookingTransfersEditor, { type TransferQuotationMeta } from "@/components/admin/booking/BookingTransfersEditor";
import BookingPassengersEditor from "@/components/admin/booking/BookingPassengersEditor";
import BookingVisasEditor from "@/components/admin/booking/BookingVisasEditor";
import BookingInsurancesEditor from "@/components/admin/booking/BookingInsurancesEditor";
import BookingCostSheet from "@/components/admin/booking/BookingCostSheet";
import BookingPayments from "@/components/admin/booking/BookingPayments";
import PaymentLinkDrawer from "@/components/admin/payments/PaymentLinkDrawer";
import PaymentLinkReadyDrawer from "@/components/admin/payments/PaymentLinkReadyDrawer";
import SupplierPayments from "@/components/admin/booking/SupplierPayments";
import BookingDocumentsTab from "@/components/admin/booking/BookingDocumentsTab";
import DocumentUpload from "@/components/admin/booking/DocumentUpload";
import HotelVoucherControl from "@/components/admin/booking/HotelVoucherControl";
import PaymentReceiptControl from "@/components/admin/booking/PaymentReceiptControl";
import BookingChatTab from "@/components/admin/booking/BookingChatTab";
import BookingTimelineTab from "@/components/admin/booking/BookingTimelineTab";
import SendMailMenu from "@/components/admin/booking/SendMailMenu";
import QuotationChangeList from "@/components/admin/booking/QuotationChangeList";
import UserSearchSelect from "@/components/admin/ui/UserSearchSelect";
import { useAuth } from "@/contexts/AuthContext";
import { canViewModule, type PermissionMap } from "@/lib/adminModules";
import { bookingsApi, quotationsApi, salesUsersApi, currenciesApi } from "@/lib/adminApi";
import { bookingTotalPrice, computeQuotationPricing } from "@/lib/quotationPricing";
import { trackingCode } from "@/lib/idCodes";
import type {
  AdminBooking, AdminBookingActivity, AdminBookingFlight, AdminBookingHotel, AdminBookingInsurance,
  AdminBookingPassenger, AdminBookingTransfer, AdminBookingVisa, AdminBookingQuotation, AdminSalesUser, BookingDocumentType, BookingStatus,
  CostSheetStatus, PaymentMode, SettlementStatus, AdminPaymentLink,
} from "@/types/admin";

interface BookingDetailProps {
  id: string;
}

const formatINR = (v: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", currencyDisplay: "code", maximumFractionDigits: 0 }).format(v);

const SENIOR_CITIZEN_AGE = 60;

/** "Feb 9, 2025". Travel dates are date-only (midnight UTC), so they're formatted in UTC to avoid shifting a day. */
const formatHeaderDate = (iso: string, dateOnly = false) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", ...(dateOnly && { timeZone: "UTC" }) });

const paxSummary = (adults: number, children: number, infants: number) =>
  [
    `${adults} ${adults === 1 ? "Adult" : "Adults"}`,
    children > 0 ? `${children} ${children === 1 ? "Child" : "Children"}` : "",
    infants > 0 ? `${infants} ${infants === 1 ? "Infant" : "Infants"}` : "",
  ].filter(Boolean).join(", ");

const STATUSES: BookingStatus[] = ["Won", "Booked", "OnTrip", "Completed", "Cancelled"];

const TABS = [
  { key: "costsheet", label: "Cost Sheet", icon: Wallet },
  { key: "passengers", label: "Co-Passengers", icon: Users },
  { key: "flights", label: "Flights", icon: Plane },
  { key: "hotels", label: "Hotels", icon: BedDouble },
  { key: "activities", label: "Activities", icon: Ticket },
  { key: "transfers", label: "Transfers", icon: ArrowRightLeft },
  { key: "visa", label: "Visa", icon: Stamp },
  { key: "insurance", label: "Insurance", icon: ShieldCheck },
  { key: "payments", label: "Customer Payments", icon: CreditCard },
  { key: "supplierpayments", label: "Supplier Payments", icon: Banknote },
  { key: "documents", label: "Documents", icon: FolderOpen },
  { key: "chat", label: "Customer Chat", icon: MessageCircle },
  { key: "timeline", label: "Timeline", icon: History },
] as const;

type TabKey = (typeof TABS)[number]["key"];

export default function BookingDetail({ id }: BookingDetailProps) {
  const { notify } = useToast();
  const { user } = useAuth();
  const isAdmin = user?.roles.includes("admin") ?? false;
  const canViewMaster = isAdmin || canViewModule(user?.permissions as PermissionMap | undefined, "BookingsMaster");
  // Cost Sheet and Supplier Payments are Bookings-Master-only (supplier cost figures).
  const visibleTabs = TABS.filter((t) => (t.key !== "costsheet" && t.key !== "supplierpayments") || canViewMaster);
  const [booking, setBooking] = useState<AdminBooking | null>(null);
  const [loading, setLoading] = useState(true);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [resolvingQuotation, setResolvingQuotation] = useState(false);
  const [tab, setTab] = useState<TabKey>("costsheet");
  const [creatingPaymentLink, setCreatingPaymentLink] = useState(false);
  const [viewingPaymentLink, setViewingPaymentLink] = useState<AdminPaymentLink | null>(null);

  const [dmcName, setDmcName] = useState("");
  const [dmcEmailSentDate, setDmcEmailSentDate] = useState("");
  const [dmcResponse, setDmcResponse] = useState("");
  const [dmcRemarks, setDmcRemarks] = useState("");
  const [savingDmc, setSavingDmc] = useState(false);

  // Booking Details (merged in from the former standalone Edit Booking page/route).
  const [quotations, setQuotations] = useState<AdminBookingQuotation[]>([]);
  const [bookingExecutives, setBookingExecutives] = useState<AdminSalesUser[]>([]);
  const [customerSupportUsers, setCustomerSupportUsers] = useState<AdminSalesUser[]>([]);
  const [detailQuotationId, setDetailQuotationId] = useState("");
  const [detailTravelDate, setDetailTravelDate] = useState("");
  const [detailStatus, setDetailStatus] = useState<BookingStatus>("Won");
  const [detailBookingExecutiveId, setDetailBookingExecutiveId] = useState("");
  const [detailCustomerSupportId, setDetailCustomerSupportId] = useState("");
  const [detailTotalAmount, setDetailTotalAmount] = useState(0);
  const [detailRemarks, setDetailRemarks] = useState("");
  const [detailSupplierTrackId, setDetailSupplierTrackId] = useState("");
  const [detailSupplierInvoiceAmount, setDetailSupplierInvoiceAmount] = useState<number | "">("");
  const [detailSupplierPaymentDueDate, setDetailSupplierPaymentDueDate] = useState("");
  const [detailSupplierInvoiceUrl, setDetailSupplierInvoiceUrl] = useState("");
  const [detailSupplierOtherDocumentUrl, setDetailSupplierOtherDocumentUrl] = useState("");
  const [detailSupplierNotes, setDetailSupplierNotes] = useState("");
  const [detailAdults, setDetailAdults] = useState(1);
  const [detailChildren, setDetailChildren] = useState(0);
  const [detailInfants, setDetailInfants] = useState(0);
  const [savingDetails, setSavingDetails] = useState(false);

  // Local drafts for each service list — the editors below only touch these on every
  // keystroke; each tab has its own explicit Save button that pushes to the server,
  // same pattern as the original single "Save Components" table.
  const [flights, setFlights] = useState<AdminBookingFlight[]>([]);
  const [hotels, setHotels] = useState<AdminBookingHotel[]>([]);
  const hotelsAutoLoadedRef = useRef(false);
  const [passengers, setPassengers] = useState<AdminBookingPassenger[]>([]);
  const [savingPassengers, setSavingPassengers] = useState(false);
  const [activities, setActivities] = useState<AdminBookingActivity[]>([]);
  const activitiesAutoLoadedRef = useRef(false);
  const [transfers, setTransfers] = useState<AdminBookingTransfer[]>([]);
  const transfersAutoLoadedRef = useRef(false);
  const [currencyOptions, setCurrencyOptions] = useState<string[]>(["INR"]);
  const [visas, setVisas] = useState<AdminBookingVisa[]>([]);
  const [insurances, setInsurances] = useState<AdminBookingInsurance[]>([]);
  const [savingFlights, setSavingFlights] = useState(false);
  const [savingHotels, setSavingHotels] = useState(false);
  const [savingActivities, setSavingActivities] = useState(false);
  const [savingTransfers, setSavingTransfers] = useState(false);
  const [savingVisas, setSavingVisas] = useState(false);
  const [savingInsurances, setSavingInsurances] = useState(false);

  // The Hotel Voucher is built from saved data, so generating with unsaved Hotels-tab edits would
  // issue a voucher that doesn't match what's on screen — the control locks until they're saved.
  const hotelsDirty = useMemo(() => {
    if (!booking) return false;
    const saved = booking.hotels.map((h) => ({ ...h, checkIn: h.checkIn?.slice(0, 10) ?? null, checkOut: h.checkOut?.slice(0, 10) ?? null, bookingDate: h.bookingDate?.slice(0, 10) ?? null }));
    return JSON.stringify(saved) !== JSON.stringify(hotels);
  }, [booking, hotels]);

  const reload = useCallback(async () => {
    const res = await bookingsApi.get(id);
    if (res.success && res.data) {
      const b = res.data;
      setBooking(b);
      setDmcName(b.dmcName ?? "");
      setDmcEmailSentDate(b.dmcEmailSentDate ? b.dmcEmailSentDate.slice(0, 10) : "");
      setDmcResponse(b.dmcResponse ?? "");
      setDmcRemarks(b.dmcRemarks ?? "");
      setDetailQuotationId(b.quotationId ?? "");
      setDetailTravelDate(b.travelDate ? b.travelDate.slice(0, 10) : "");
      setDetailStatus(b.status);
      setDetailBookingExecutiveId(b.bookingExecutiveId ?? "");
      setDetailCustomerSupportId(b.customerSupportId ?? "");
      setDetailTotalAmount(b.totalAmount);
      setDetailRemarks(b.remarks ?? "");
      setDetailSupplierTrackId(b.supplierTrackId ?? "");
      setDetailSupplierInvoiceAmount(b.supplierInvoiceAmount ?? "");
      setDetailSupplierPaymentDueDate(b.supplierPaymentDueDate?.slice(0, 10) ?? "");
      setDetailSupplierInvoiceUrl(b.supplierInvoiceUrl ?? "");
      setDetailSupplierOtherDocumentUrl(b.supplierOtherDocumentUrl ?? "");
      setDetailSupplierNotes(b.supplierNotes ?? "");
      setDetailAdults(b.adults);
      setDetailChildren(b.children);
      setDetailInfants(b.infants);
      setPassengers(b.passengers);
      setFlights(b.flights);
      setHotels(b.hotels.map((h) => ({ ...h, checkIn: h.checkIn?.slice(0, 10) ?? null, checkOut: h.checkOut?.slice(0, 10) ?? null, bookingDate: h.bookingDate?.slice(0, 10) ?? null })));
      setActivities(b.activities.map((a) => ({ ...a, activityDate: a.activityDate?.slice(0, 10) ?? null, bookingDate: a.bookingDate?.slice(0, 10) ?? null })));
      setTransfers(b.transfers.map((t) => ({ ...t, bookingDate: t.bookingDate?.slice(0, 10) ?? null })));
      setVisas(b.visas.map((v) => ({
        ...v,
        applicationDate: v.applicationDate?.slice(0, 10) ?? null,
        issueDate: v.issueDate?.slice(0, 10) ?? null,
        expiryDate: v.expiryDate?.slice(0, 10) ?? null,
      })));
      setInsurances(b.insurances.map((ins) => ({
        ...ins,
        travelStartDate: ins.travelStartDate?.slice(0, 10) ?? null,
        travelEndDate: ins.travelEndDate?.slice(0, 10) ?? null,
      })));
    } else {
      notify(res.message || "Unable to load booking", "error");
    }
    setLoading(false);
  }, [id, notify]);

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => {
    if ((tab === "costsheet" || tab === "supplierpayments") && !canViewMaster) setTab("passengers");
  }, [tab, canViewMaster]);

  // The quotation is usually edited in another tab ("View Quotation" opens one), so re-check when this
  // tab regains focus. Only the flag is updated — a full reload would wipe unsaved edits on this page.
  const hasQuotation = !!booking?.quotationId;
  useEffect(() => {
    if (!hasQuotation) return;
    const recheck = async () => {
      if (document.visibilityState !== "visible") return;
      const res = await bookingsApi.getQuotationChangeStatus(id);
      const status = res.success ? res.data : null;
      if (status?.quotationChanged) {
        setBooking((prev) => (prev ? { ...prev, quotationChanged: true, quotationChanges: status.quotationChanges ?? null } : prev));
      }
    };
    window.addEventListener("focus", recheck);
    document.addEventListener("visibilitychange", recheck);
    return () => {
      window.removeEventListener("focus", recheck);
      document.removeEventListener("visibilitychange", recheck);
    };
  }, [id, hasQuotation]);

  const resolveQuotationChange = async (action: "refresh" | "keep") => {
    if (resolvingQuotation) return;
    setResolvingQuotation(true);
    try {
      const res = await bookingsApi.resolveQuotationChange(id, action);
      if (!res.success) {
        notify(res.message || "Unable to update booking from quotation", "error");
        return;
      }
      if (action === "refresh") {
        notify("Booking refreshed from the updated quotation", "success");
        await reload();
      } else {
        setBooking((prev) => (prev ? { ...prev, quotationChanged: false } : prev));
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : "Unexpected error", "error");
    } finally {
      setResolvingQuotation(false);
    }
  };

  // Admin-only Lock/Unlock of the linked quotation — the button flips with its current state.
  const [lockBusy, setLockBusy] = useState(false);
  const quotationLocked = !!booking?.quotation?.isLocked;
  const toggleQuotationLock = async () => {
    if (!booking?.quotationId || lockBusy) return;
    setLockBusy(true);
    try {
      const res = await quotationsApi.setLock(booking.quotationId, !quotationLocked);
      if (!res.success || !res.data) return notify(res.message || "Unable to change the quotation lock", "error");
      const lock = res.data;
      setBooking((prev) => (prev && prev.quotation ? { ...prev, quotation: { ...prev.quotation, ...lock } } : prev));
      notify(lock.isLocked ? "Quotation frozen — employees can't open it now" : "Quotation released — employees can open it again", "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Unable to change the quotation lock", "error");
    } finally {
      setLockBusy(false);
    }
  };

  useEffect(() => {
    (async () => {
      const [beRes, csRes] = await Promise.all([
        salesUsersApi.list("BookingExecutive"),
        salesUsersApi.list("CustomerSupport"),
      ]);
      if (beRes.success) setBookingExecutives(beRes.data);
      if (csRes.success) setCustomerSupportUsers(csRes.data);
    })();
    currenciesApi.list({ pageSize: 100, filter: { status: "Active" } }).then((res) => {
      if (res.success) {
        const codes = res.data.items.map((c) => c.code);
        setCurrencyOptions(codes.includes("INR") ? codes : ["INR", ...codes]);
      }
    });
  }, []);

  // Load quotations for the booking's lead (the "Quotation" dropdown) — merge in the
  // currently-linked quotation so it still shows even if it falls outside the list.
  useEffect(() => {
    if (!booking?.leadId) return;
    quotationsApi.list({ leadId: booking.leadId, pageSize: 100 }).then((res) => {
      if (!res.success) return;
      setQuotations(() => {
        const items = res.data.items;
        if (booking.quotation && !items.some((q) => q.id === booking.quotation!.id)) {
          return [...items, booking.quotation];
        }
        return items;
      });
    });
  }, [booking?.leadId, booking?.quotation]);

  const selectedQuotation = quotations.find((q) => q.id === detailQuotationId) ?? null;

  useEffect(() => {
    hotelsAutoLoadedRef.current = false;
    activitiesAutoLoadedRef.current = false;
    transfersAutoLoadedRef.current = false;
  }, [id]);

  // One-time auto-load: if this booking has no hotel rows yet and its Quotation has hotel
  // options, copy them in once (reusing the Quotation hotel selection's own id as the
  // booking row's id, so the D2D Cost/Currency/Total Cost columns can mirror the matching
  // QuotationItem by sourceId). After this first load, rows are fully independent — edits
  // here never write back to the Quotation.
  useEffect(() => {
    if (hotelsAutoLoadedRef.current) return;
    if (!booking) return;
    if (hotels.length > 0) {
      hotelsAutoLoadedRef.current = true;
      return;
    }
    if (!selectedQuotation) return;
    hotelsAutoLoadedRef.current = true;
    const rows: AdminBookingHotel[] = selectedQuotation.hotelOptions.flatMap((g) =>
      g.hotels.map((h) => ({
        id: h.id,
        hotelName: h.hotelName,
        hotelCategory: h.category ?? "",
        checkIn: h.checkIn || null,
        checkOut: h.checkOut || null,
        nights: h.nights,
        rooms: h.rooms,
        roomCategory: "",
        roomType: h.roomType,
        mealPlan: h.mealPlan,
        occupancy: "",
        amenities: h.amenities,
        hotelAddress: "",
        googleMapLink: h.googleMapUrl ?? null,
        hotelContactNumber: "",
        supplier: "",
        voucherUrl: null,
        bookedCurrency: "INR",
        paymentMode: "Cash",
        bookingDate: null,
        bookingPnr: "",
        updatedBy: "",
      })),
    );
    if (rows.length > 0) setHotels(rows);
  }, [booking, hotels.length, selectedQuotation]);

  const hotelQuotationMeta = new Map<string, HotelQuotationMeta>();
  if (selectedQuotation) {
    for (const g of selectedQuotation.hotelOptions) {
      for (const h of g.hotels) {
        const item = selectedQuotation.items.find((it) => it.sourceId === h.id);
        hotelQuotationMeta.set(h.id, {
          optionLabel: g.label,
          currencyCode: item?.currencyCode ?? "INR",
          cost: item?.cost ?? 0,
          qty: item?.qty ?? h.nights,
        });
      }
    }
  }

  // Same one-time auto-load as hotels above, reusing the Quotation activity's own id as the
  // booking row's id so D2D Cost/Total Cost can mirror the matching QuotationItem by sourceId.
  useEffect(() => {
    if (activitiesAutoLoadedRef.current) return;
    if (!booking) return;
    if (activities.length > 0) {
      activitiesAutoLoadedRef.current = true;
      return;
    }
    if (!selectedQuotation) return;
    activitiesAutoLoadedRef.current = true;
    const rows: AdminBookingActivity[] = selectedQuotation.activities.map((a) => ({
      id: a.id,
      activityName: a.name,
      activityDate: a.activityDate || null,
      activityTime: a.activityTime,
      duration: a.duration,
      tourType: "Private",
      pickupIncluded: false,
      pickupTime: a.reportingTime,
      pax: a.pax || 1,
      supplier: "",
      voucherUrl: null,
      invoiceUrl: null,
      bookedCurrency: "INR",
      paymentMode: "Cash",
      bookingDate: null,
      bookingPnr: "",
      updatedBy: "",
    }));
    if (rows.length > 0) setActivities(rows);
  }, [booking, activities.length, selectedQuotation]);

  // Same one-time auto-load as hotels above, reusing the Quotation transfer's own id as the
  // booking row's id so D2D Cost/Total Cost can mirror the matching QuotationItem by sourceId.
  useEffect(() => {
    if (transfersAutoLoadedRef.current) return;
    if (!booking) return;
    if (transfers.length > 0) {
      transfersAutoLoadedRef.current = true;
      return;
    }
    if (!selectedQuotation) return;
    transfersAutoLoadedRef.current = true;
    const rows: AdminBookingTransfer[] = selectedQuotation.transfers.map((t) => ({
      id: t.id,
      transferType: t.name,
      vehicleType: t.vehicleType,
      mode: t.mode,
      pickupAt: null,
      pickupLocation: t.pickupLocation,
      dropLocation: t.dropLocation,
      driverName: "",
      driverMobile: "",
      vehicleNumber: "",
      supplier: "",
      voucherUrl: null,
      invoiceUrl: null,
      bookedCurrency: "INR",
      paymentMode: "Cash",
      bookingDate: null,
      bookingPnr: "",
      updatedBy: "",
    }));
    if (rows.length > 0) setTransfers(rows);
  }, [booking, transfers.length, selectedQuotation]);

  const activityQuotationMeta = new Map<string, ActivityQuotationMeta>();
  const transferQuotationMeta = new Map<string, TransferQuotationMeta>();
  if (selectedQuotation) {
    for (const a of selectedQuotation.activities) {
      const item = selectedQuotation.items.find((it) => it.sourceId === a.id);
      activityQuotationMeta.set(a.id, { cost: item?.cost ?? 0, qty: item?.qty ?? 1 });
    }
    for (const t of selectedQuotation.transfers) {
      const item = selectedQuotation.items.find((it) => it.sourceId === t.id);
      transferQuotationMeta.set(t.id, { cost: item?.cost ?? 0, qty: item?.qty ?? 1 });
    }
  }

  // Selling Price on the Cost Sheet mirrors D2D Cost (qty × cost) for services that have one
  // (Hotel/Activity/Transfer, sourced from the linked Quotation) — Flight/Visa/Insurance have
  // no quotation cost mirroring yet, so those rows keep a manually-entered Selling Price.
  const d2dCostBySourceId = new Map<string, number>();
  for (const [id, m] of hotelQuotationMeta) d2dCostBySourceId.set(id, m.qty * m.cost);
  for (const [id, m] of activityQuotationMeta) d2dCostBySourceId.set(id, m.qty * m.cost);
  for (const [id, m] of transferQuotationMeta) d2dCostBySourceId.set(id, m.qty * m.cost);

  const changeStatus = async (status: BookingStatus) => {
    if (!booking || status === booking.status || updatingStatus) return;
    setUpdatingStatus(true);
    try {
      const res = await bookingsApi.updateStatus(id, status);
      if (!res.success) {
        notify(res.message || "Unable to update status", "error");
        return;
      }
      notify(`Status updated to ${status}`, "success");
      await reload();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Unable to update status", "error");
    } finally {
      setUpdatingStatus(false);
    }
  };

  const saveDetails = async () => {
    if (!booking || savingDetails) return;
    setSavingDetails(true);
    try {
      const res = await bookingsApi.update(id, {
        quotationId: detailQuotationId || null,
        travelDate: detailTravelDate || null,
        bookingExecutiveId: detailBookingExecutiveId || null,
        customerSupportId: detailCustomerSupportId || null,
        totalAmount: detailTotalAmount,
        remarks: detailRemarks,
        supplierTrackId: detailSupplierTrackId || null,
        supplierInvoiceAmount: detailSupplierInvoiceAmount === "" ? null : detailSupplierInvoiceAmount,
        supplierPaymentDueDate: detailSupplierPaymentDueDate || null,
        supplierInvoiceUrl: detailSupplierInvoiceUrl || null,
        supplierOtherDocumentUrl: detailSupplierOtherDocumentUrl || null,
        supplierNotes: detailSupplierNotes || null,
        adults: detailAdults,
        children: detailChildren,
        infants: detailInfants,
      });
      if (!res.success) {
        notify(res.message || "Unable to update booking", "error");
        return;
      }
      if (detailStatus !== booking.status) await bookingsApi.updateStatus(id, detailStatus);
      notify("Booking details updated", "success");
      await reload();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Unexpected error", "error");
    } finally {
      setSavingDetails(false);
    }
  };

  const saveDmc = async () => {
    if (savingDmc) return;
    setSavingDmc(true);
    try {
      const res = await bookingsApi.updateDmc(id, { dmcName, dmcEmailSentDate: dmcEmailSentDate || null, dmcResponse, dmcRemarks });
      if (!res.success) {
        notify(res.message || "Unable to save DMC details", "error");
        return;
      }
      notify("DMC communication saved", "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Unexpected error", "error");
    } finally {
      setSavingDmc(false);
    }
  };

  const saveFlights = async () => {
    if (savingFlights) return;
    setSavingFlights(true);
    try {
      const res = await bookingsApi.saveFlights(id, flights);
      if (!res.success) {
        notify(res.message || "Unable to save flights", "error");
        return;
      }
      notify("Flights saved", "success");
      await reload();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Unexpected error", "error");
    } finally {
      setSavingFlights(false);
    }
  };
  const saveHotels = async () => {
    if (savingHotels) return;
    setSavingHotels(true);
    try {
      const res = await bookingsApi.saveHotels(id, hotels);
      if (!res.success) {
        notify(res.message || "Unable to save hotels", "error");
        return;
      }
      notify("Hotels saved", "success");
      await reload();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Unexpected error", "error");
    } finally {
      setSavingHotels(false);
    }
  };
  const savePassengers = async () => {
    if (savingPassengers) return;
    setSavingPassengers(true);
    try {
      const res = await bookingsApi.savePassengers(id, passengers);
      if (!res.success) {
        notify(res.message || "Unable to save passengers", "error");
        return;
      }
      notify("Passengers saved", "success");
      await reload();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Unexpected error", "error");
    } finally {
      setSavingPassengers(false);
    }
  };
  const saveActivities = async () => {
    if (savingActivities) return;
    setSavingActivities(true);
    try {
      const res = await bookingsApi.saveActivities(id, activities);
      if (!res.success) {
        notify(res.message || "Unable to save activities", "error");
        return;
      }
      notify("Activities saved", "success");
      await reload();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Unexpected error", "error");
    } finally {
      setSavingActivities(false);
    }
  };
  const saveTransfers = async () => {
    if (savingTransfers) return;
    setSavingTransfers(true);
    try {
      const res = await bookingsApi.saveTransfers(id, transfers);
      if (!res.success) {
        notify(res.message || "Unable to save transfers", "error");
        return;
      }
      notify("Transfers saved", "success");
      await reload();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Unexpected error", "error");
    } finally {
      setSavingTransfers(false);
    }
  };
  const loadHotelsFromQuotation = () => {
    if (!booking?.quotation) return;
    const quotationHotels = booking.quotation.hotelOptions.flatMap((g) => g.hotels);
    const existingIds = new Set(hotels.map((h) => h.id));

    // Rows already copied from the quotation keep their edits, but any of these fields still
    // blank (e.g. copied before the quotation had them filled in) are back-filled from it.
    let refreshed = 0;
    const backfilled = hotels.map((row) => {
      const src = quotationHotels.find((q) => q.id === row.id);
      if (!src) return row;
      const patch: Partial<AdminBookingHotel> = {};
      if (!row.roomType && src.roomType) patch.roomType = src.roomType;
      if (!row.mealPlan && src.mealPlan) patch.mealPlan = src.mealPlan;
      if (!row.checkIn && src.checkIn) patch.checkIn = src.checkIn;
      if (!row.checkOut && src.checkOut) patch.checkOut = src.checkOut;
      if (Object.keys(patch).length === 0) return row;
      refreshed += 1;
      return { ...row, ...patch };
    });

    const rows: AdminBookingHotel[] = quotationHotels
      .filter((h) => !existingIds.has(h.id))
      .map((h) => ({
        id: h.id,
        hotelName: h.hotelName,
        hotelCategory: h.category ?? "",
        checkIn: h.checkIn || null,
        checkOut: h.checkOut || null,
        nights: h.nights,
        rooms: h.rooms,
        roomCategory: "",
        roomType: h.roomType,
        mealPlan: h.mealPlan,
        occupancy: "",
        amenities: h.amenities,
        hotelAddress: "",
        googleMapLink: h.googleMapUrl ?? null,
        hotelContactNumber: "",
        supplier: "",
        voucherUrl: null,
        bookedCurrency: "INR",
        paymentMode: "Cash",
        bookingDate: null,
        bookingPnr: "",
        updatedBy: "",
      }));
    setHotels([...backfilled, ...rows]);
    if (rows.length > 0 || refreshed > 0) {
      const parts = [
        rows.length > 0 ? `${rows.length} hotel(s) loaded` : "",
        refreshed > 0 ? `${refreshed} existing hotel(s) updated with missing details` : "",
      ].filter(Boolean);
      notify(`${parts.join(", ")} from quotation`, "success");
    } else {
      notify("All hotels from the quotation are already loaded", "info");
    }
  };

  const loadActivitiesFromQuotation = () => {
    if (!booking?.quotation) return;
    const existingIds = new Set(activities.map((a) => a.id));
    const rows: AdminBookingActivity[] = booking.quotation.activities
      .filter((a) => !existingIds.has(a.id))
      .map((a) => ({
        id: a.id,
        activityName: a.name,
        activityDate: a.activityDate || null,
        activityTime: a.activityTime,
        duration: a.duration,
        tourType: "Private",
        pickupIncluded: false,
        pickupTime: a.reportingTime,
        pax: a.pax || 1,
        supplier: "",
        voucherUrl: null,
        invoiceUrl: null,
        bookedCurrency: "INR",
        paymentMode: "Cash",
        bookingDate: null,
        bookingPnr: "",
        updatedBy: "",
      }));
    setActivities((prev) => [...prev, ...rows]);
    notify(rows.length > 0 ? `${rows.length} activity(ies) loaded from quotation` : "All activities from the quotation are already loaded", rows.length > 0 ? "success" : "info");
  };

  const loadTransfersFromQuotation = () => {
    if (!booking?.quotation) return;
    const existingIds = new Set(transfers.map((t) => t.id));
    const rows: AdminBookingTransfer[] = booking.quotation.transfers
      .filter((t) => !existingIds.has(t.id))
      .map((t) => ({
        id: t.id,
        transferType: t.name,
        vehicleType: t.vehicleType,
        mode: t.mode,
        pickupAt: null,
        pickupLocation: t.pickupLocation,
        dropLocation: t.dropLocation,
        driverName: "",
        driverMobile: "",
        vehicleNumber: "",
        supplier: "",
        voucherUrl: null,
        invoiceUrl: null,
        bookedCurrency: "INR",
        paymentMode: "Cash",
        bookingDate: null,
        bookingPnr: "",
        updatedBy: "",
      }));
    setTransfers((prev) => [...prev, ...rows]);
    notify(rows.length > 0 ? `${rows.length} transfer(s) loaded from quotation` : "All transfers from the quotation are already loaded", rows.length > 0 ? "success" : "info");
  };

  // Booked Cost lives on the Cost Sheet (one entry per service row, auto-reconciled by
  // sourceId) — this just gives each service tab a quick inline editor for that one field
  // instead of sending Operations to a separate tab for it.
  const updateBookedCost = async (sourceId: string, bookingCost: number) => {
    const entry = booking?.costSheet.find((e) => e.sourceId === sourceId);
    if (!entry) return;
    const res = await bookingsApi.saveCostSheet(id, [{ id: entry.id, bookingCost }]);
    if (!res.success) return notify(res.message || "Unable to save booked cost", "error");
    reload();
  };

  const updateSettlementCost = async (sourceId: string, settlementCost: number) => {
    const entry = booking?.costSheet.find((e) => e.sourceId === sourceId);
    if (!entry) return;
    const res = await bookingsApi.saveCostSheet(id, [{ id: entry.id, settlementCost }]);
    if (!res.success) return notify(res.message || "Unable to save settlement cost", "error");
    reload();
  };

  // D2D Cost/Selling Price is only auto-synced (and read-only) for rows that came from the
  // linked Quotation's Pricing step — a row added manually here has no quotation cost to mirror,
  // so it keeps a plain, directly-editable Selling Price on the Cost Sheet (same rule
  // BookingCostSheet.tsx already applies via d2dCostBySourceId).
  const updateSellingPrice = async (sourceId: string, sellingPrice: number) => {
    const entry = booking?.costSheet.find((e) => e.sourceId === sourceId);
    if (!entry) return;
    const res = await bookingsApi.saveCostSheet(id, [{ id: entry.id, sellingPrice }]);
    if (!res.success) return notify(res.message || "Unable to save D2D cost", "error");
    reload();
  };

  const saveVisas = async () => {
    if (savingVisas) return;
    setSavingVisas(true);
    try {
      const res = await bookingsApi.saveVisas(id, visas);
      if (!res.success) {
        notify(res.message || "Unable to save visas", "error");
        return;
      }
      notify("Visas saved", "success");
      await reload();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Unexpected error", "error");
    } finally {
      setSavingVisas(false);
    }
  };
  const saveInsurances = async () => {
    if (savingInsurances) return;
    setSavingInsurances(true);
    try {
      const res = await bookingsApi.saveInsurances(id, insurances);
      if (!res.success) {
        notify(res.message || "Unable to save insurance", "error");
        return;
      }
      notify("Insurance saved", "success");
      await reload();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Unexpected error", "error");
    } finally {
      setSavingInsurances(false);
    }
  };

  const saveCostSheet = async (rows: { id: string; supplierName?: string; bookingCost?: number; settlementCost?: number; sellingPrice?: number; status?: CostSheetStatus; remarks?: string | null }[]) => {
    const res = await bookingsApi.saveCostSheet(id, rows);
    if (!res.success) return notify(res.message || "Unable to save cost sheet", "error");
    notify("Cost sheet saved", "success");
    reload();
  };

  const addCustomerPayment = async (payload: { paymentDate: string; paymentMode: PaymentMode; amount: number; transactionReference?: string; referenceImageUrl?: string; remarks?: string }) => {
    const res = await bookingsApi.addCustomerPayment(id, payload);
    if (!res.success) {
      notify(res.message || "Unable to record payment", "error");
      return false;
    }
    notify("Customer payment recorded", "success");
    reload();
    return true;
  };
  const removeCustomerPayment = async (paymentId: string) => {
    const res = await bookingsApi.removeCustomerPayment(id, paymentId);
    if (!res.success) return notify(res.message || "Unable to remove payment", "error");
    notify("Customer payment removed", "success");
    reload();
  };
  const addSupplierPayment = async (payload: { supplierName: string; paymentDate: string; amount: number; paymentMode: PaymentMode; transactionReference?: string; referenceImageUrl?: string; settlementStatus: SettlementStatus }) => {
    const res = await bookingsApi.addSupplierPayment(id, payload);
    if (!res.success) {
      notify(res.message || "Unable to record supplier payment", "error");
      return false;
    }
    notify("Supplier payment recorded", "success");
    reload();
    return true;
  };
  const removeSupplierPayment = async (paymentId: string) => {
    const res = await bookingsApi.removeSupplierPayment(id, paymentId);
    if (!res.success) return notify(res.message || "Unable to remove supplier payment", "error");
    notify("Supplier payment removed", "success");
    reload();
  };
  const uploadDocument = async (type: BookingDocumentType, url: string, description?: string) => {
    const res = await bookingsApi.uploadDocument(id, type, url, description);
    if (!res.success) return notify(res.message || "Unable to upload document", "error");
    notify("Document uploaded", "success");
    reload();
  };
  const removeDocument = async (docId: string) => {
    const res = await bookingsApi.removeDocument(id, docId);
    if (!res.success) return notify(res.message || "Unable to remove document", "error");
    reload();
  };

  const addNote = async (authorName: string, message: string) => {
    const res = await bookingsApi.addNote(id, authorName, message);
    if (!res.success) return notify(res.message || "Unable to add note", "error");
    reload();
  };

  if (loading) {
    return (
      <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center text-sm text-slate-500">
        <span className="inline-block w-5 h-5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mr-2 align-middle" />
        Loading…
      </div>
    );
  }

  if (!booking) {
    return (
      <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center text-sm text-slate-500">
        Booking not found.
      </div>
    );
  }

  const shareUrl = booking.quotation?.shareToken ? `/quote/${booking.quotation.shareToken}` : null;

  // Header summary line. Nights come from the linked Quotation (its own field, else its date range);
  // departure city has no field of its own, so it's the origin of the booking's first flight.
  const q = booking.quotation;
  const nights = q?.nights ?? (q?.travelDate && q.travelEndDate ? tripLengthFromDates(q.travelDate.slice(0, 10), q.travelEndDate.slice(0, 10))?.nights : null);
  const departureCity = booking.flights[0]?.fromLocation?.trim() ?? "";
  const seniorCount = booking.passengers.filter((p) => p.paxType === "Adult" && (p.age ?? 0) >= SENIOR_CITIZEN_AGE).length;

  // Margin/Deal Price mirror the linked Quotation's own pricing step (cost -> +margin -> +GST = grand total);
  // Payment Received is the Payments tab's Customer Payments total (same figure shown there).
  // marginPercent is stripped server-side for viewers without BookingsMaster, so when it's absent the
  // Deal Price comes from the server's own figure (booking.dealPrice) and Margin isn't available at all.
  const pricedQuotation = selectedQuotation?.marginPercent !== undefined ? { ...selectedQuotation, marginPercent: selectedQuotation.marginPercent } : null;
  const quotePricing = selectedQuotation
    ? (() => {
        if (!pricedQuotation) return { marginValue: null, sellingPrice: booking.dealPrice ?? 0 };
        const { marginValue, dealPrice } = computeQuotationPricing(pricedQuotation);
        return { marginValue, sellingPrice: dealPrice };
      })()
    : null;
  // Payments tab total price (= deal price) — the same figure the server caps payments at.
  const totalPrice = (pricedQuotation ? bookingTotalPrice({ totalAmount: booking.totalAmount, quotation: pricedQuotation }) : booking.dealPrice) ?? undefined;
  const totalPaid = booking.customerPayments.reduce((sum, p) => sum + p.amount, 0);
  // Same figure the Supplier Payments tab totals up — shown read-only here so it can't drift from that ledger.
  const supplierTotalPaid = booking.supplierPayments.reduce((sum, p) => sum + p.amount, 0);

  const anyBusy =
    updatingStatus || savingDetails || savingDmc || savingPassengers || savingFlights || savingHotels ||
    savingActivities || savingTransfers || savingVisas || savingInsurances;
  const busyLabel = updatingStatus
    ? "Updating status…"
    : savingDetails
    ? "Updating booking details…"
    : savingDmc
    ? "Saving DMC details…"
    : savingPassengers
    ? "Saving passengers…"
    : savingFlights
    ? "Saving flights…"
    : savingHotels
    ? "Saving hotels…"
    : savingActivities
    ? "Saving activities…"
    : savingTransfers
    ? "Saving transfers…"
    : savingVisas
    ? "Saving visas…"
    : savingInsurances
    ? "Saving insurance…"
    : "";

  return (
    <div className="space-y-6">
      <LoadingOverlay show={anyBusy} label={busyLabel} />
      <ConfirmModal
        open={!!booking.quotationChanged}
        tone="primary"
        title="Quotation has been updated"
        message="The linked quotation was changed after this booking was last synced. Refresh to bring in its latest trip details, hotels, activities and transfers (supplier, PNR and cost entries are kept, and any unsaved edits on this page are discarded), or keep the booking as it is."
        confirmText="Refresh booking"
        cancelText="Keep current data"
        loading={resolvingQuotation}
        onConfirm={() => resolveQuotationChange("refresh")}
        onCancel={() => resolveQuotationChange("keep")}
      >
        <QuotationChangeList changes={booking.quotationChanges} />
      </ConfirmModal>
      {/* Identity + quick actions */}
      <div className="rounded-2xl bg-white border border-slate-200 p-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <div className="flex items-center flex-wrap gap-x-4 gap-y-1">
              <span className="font-mono text-sm font-semibold text-slate-500">{booking.lead ? trackingCode(booking.lead.seq) : ""}</span>
              <h1 className="text-2xl font-bold text-slate-900">{booking.lead?.customerName ?? "—"}</h1>
              {booking.lead?.mobile && (
                <span className="inline-flex items-center gap-1.5 text-sm text-slate-600"><Phone className="w-4 h-4 text-slate-400" /> {booking.lead.mobile}</span>
              )}
              {booking.lead?.email && (
                <span className="inline-flex items-center gap-1.5 text-sm text-slate-600"><Mail className="w-4 h-4 text-slate-400" /> {booking.lead.email}</span>
              )}
            </div>
            <p className="text-sm text-slate-500 mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5">
              <span className="font-semibold text-slate-700">{[nights ? `${nights}N` : "", booking.destination?.name ? `to ${booking.destination.name}` : ""].filter(Boolean).join(" ") || "—"}</span>
              {booking.travelDate && (
                <span><span className="font-semibold text-slate-700">Dept:</span> {[formatHeaderDate(booking.travelDate, true), departureCity].filter(Boolean).join(", ")}</span>
              )}
              <span><span className="font-semibold text-slate-700">Conv:</span> {formatHeaderDate(booking.createdDate)}</span>
              <span>
                <span className="font-semibold text-slate-700">Pax:</span> {paxSummary(booking.adults, booking.children, booking.infants)}
                {seniorCount > 0 && <span className="text-red-600"> ({seniorCount > 1 ? `${seniorCount} Senior Citizens` : "Senior Citizen"})</span>}
              </span>
            </p>
          </div>
          {quotePricing && (
            <div className="flex items-center gap-4">
              {/* Margin is Bookings-Master-only, same as the supplier/cost figures. */}
              {canViewMaster && quotePricing.marginValue !== null && (
                <>
                  <div className="text-right">
                    <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Margin</div>
                    <div className="text-lg font-bold text-slate-900">{formatINR(quotePricing.marginValue)}</div>
                  </div>
                  <div className="w-px h-9 bg-slate-200" />
                </>
              )}
              <div className="text-right">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Deal Price</div>
                <div className="text-lg font-bold text-slate-900">{formatINR(quotePricing.sellingPrice)}</div>
              </div>
              <div className="w-px h-9 bg-slate-200" />
              <div className="text-right">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Payment Received</div>
                <div className="text-lg font-bold text-emerald-600">{formatINR(totalPaid)}</div>
              </div>
            </div>
          )}
        </div>

        <div className="mt-5 pt-5 border-t border-slate-100">
          <BookingStatusStepper status={booking.status} onChange={changeStatus} disabled={updatingStatus} />
        </div>

        <div className="flex flex-wrap gap-2 mt-5 pt-5 border-t border-slate-100">
          {booking.quotationId && (
            <Link href={`/admin/quotations/${booking.quotationId}/edit`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              {quotationLocked && !isAdmin ? <Lock className="w-3.5 h-3.5 text-amber-600" /> : <ExternalLink className="w-3.5 h-3.5" />} View Quotation
            </Link>
          )}
          {/* Admin-only quotation lock: while locked, employees can't open the quotation at all. */}
          {isAdmin && booking.quotationId && (
            <button
              type="button"
              onClick={toggleQuotationLock}
              disabled={lockBusy}
              title={quotationLocked ? `Frozen${booking.quotation?.lockedBy ? ` by ${booking.quotation.lockedBy}` : ""} — click to let employees open it again` : "Stop employees opening or changing this quotation"}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold disabled:opacity-50 ${
                quotationLocked ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100" : "border-slate-200 text-slate-700 hover:bg-slate-50"
              }`}
            >
              {quotationLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              {lockBusy ? "Saving…" : quotationLocked ? "Release Quotation" : "Freeze Quotation"}
              {quotationLocked && booking.quotation?.unlockRequestedAt && (
                <span className="ml-0.5 rounded-full bg-amber-600 px-1.5 py-px text-[10px] font-bold text-white" title={`Unlock requested by ${booking.quotation.unlockRequestedBy ?? "an employee"}`}>
                  Requested{booking.quotation.unlockRequestedBy ? ` · ${booking.quotation.unlockRequestedBy.split(" ")[0]}` : ""}
                </span>
              )}
            </button>
          )}
          {shareUrl && (
            <a href={shareUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              <LinkIcon className="w-3.5 h-3.5" /> Open Web Quotation
            </a>
          )}
          <a href={`/api/admin/bookings/${id}/travel-voucher`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700">
            <FileDown className="w-3.5 h-3.5" /> Generate Travel Voucher
          </a>
          <PaymentReceiptControl
            bookingId={id}
            issuedAt={booking.paymentReceiptIssuedAt}
            stale={booking.paymentReceiptStale}
            hasPayments={booking.customerPayments.length > 0}
            onChange={(meta) => setBooking((prev) => (prev ? { ...prev, ...meta } : prev))}
          />
          <a href={`/api/admin/bookings/${id}/invoice?kind=customer`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700">
            <Mail className="w-3.5 h-3.5" /> Generate Invoice
          </a>
          <SendMailMenu bookingId={id} />
        </div>
      </div>

      {/* 1. Booking Details (editable — merged in from the former standalone Edit Booking page) */}
      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 className="text-lg font-bold text-slate-900">Booking Details</h2>
          <button
            type="button"
            onClick={saveDetails}
            disabled={savingDetails}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
          >
            {savingDetails && <span className="inline-block w-4 h-4 border-2 border-white/70 border-t-transparent rounded-full animate-spin" />}
            {savingDetails ? "Updating…" : "Update"}
          </button>
        </div>

        <div className="p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Won Lead">
              <input className={inputCls} value={booking.lead ? `${trackingCode(booking.lead.seq)} — ${booking.lead.customerName}` : ""} disabled />
            </Field>
            <Field label="Quotation" hint="Optional — the winning quote">
              <select className={selectCls} value={detailQuotationId} onChange={(e) => setDetailQuotationId(e.target.value)}>
                <option value="">No quotation</option>
                {quotations.map((q) => (
                  <option key={q.id} value={q.id}>
                    {booking.lead ? trackingCode(booking.lead.seq) : q.id} · {q.status} · {new Date(q.createdDate).toLocaleDateString("en-IN")}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Customer">
              <input className={inputCls} value={booking.lead?.customerName ?? ""} disabled />
            </Field>
            <Field label="Destination">
              <input className={inputCls} value={booking.destination?.name ?? ""} disabled />
            </Field>
            <Field label="Mobile">
              <input className={inputCls} value={booking.lead?.mobile ?? ""} disabled />
            </Field>
            <Field label="Email">
              <input className={inputCls} value={booking.lead?.email ?? ""} disabled />
            </Field>
            <Field label="Travel Date">
              <DateInput value={detailTravelDate} onChange={(iso) => setDetailTravelDate(iso)} />
            </Field>
            <Field label="Booking Status">
              <select className={selectCls} value={detailStatus} onChange={(e) => setDetailStatus(e.target.value as BookingStatus)}>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </Field>
            <Field label="Adults">
              <input type="number" min={1} className={inputCls} value={detailAdults} onChange={(e) => setDetailAdults(Math.max(1, Number(e.target.value) || 1))} />
            </Field>
            <Field label="Children">
              <input type="number" min={0} className={inputCls} value={detailChildren} onChange={(e) => setDetailChildren(Math.max(0, Number(e.target.value) || 0))} />
            </Field>
            <Field label="Infants">
              <input type="number" min={0} className={inputCls} value={detailInfants} onChange={(e) => setDetailInfants(Math.max(0, Number(e.target.value) || 0))} />
            </Field>
            <Field label="Sales Executive">
              <input className={inputCls} value={booking.quotation?.salesExecutive ? `${booking.quotation.salesExecutive.firstName} ${booking.quotation.salesExecutive.lastName}` : ""} disabled />
            </Field>
            <Field label="Assign Operations Executive">
              <UserSearchSelect
                users={bookingExecutives}
                value={detailBookingExecutiveId}
                onChange={setDetailBookingExecutiveId}
                placeholder="Search Operations Executive…"
              />
            </Field>
            <Field label="Assign Customer Support">
              <UserSearchSelect
                users={customerSupportUsers}
                value={detailCustomerSupportId}
                onChange={setDetailCustomerSupportId}
                placeholder="Search Customer Support…"
              />
            </Field>
            <Field label="Total Amount (INR)">
              <input type="number" min={0} className={inputCls} value={detailTotalAmount} onChange={(e) => setDetailTotalAmount(Number(e.target.value) || 0)} />
            </Field>
            <Field label="Paid Amount" hint="Sum of Customer Payments — add or edit payments in the Payments tab">
              <input className={inputCls} value={formatINR(totalPaid)} disabled />
            </Field>
          </div>

          <Field label="Remarks">
            <textarea className={textareaCls} value={detailRemarks} onChange={(e) => setDetailRemarks(e.target.value)} rows={4} />
          </Field>
        </div>
      </div>

      {/* 2. Overview — Supplier Invoice and DMC Communication carry internal cost/ops data, so this whole card is Bookings Master-only. */}
      {canViewMaster && (
      <div className="rounded-2xl bg-white border border-slate-200 p-6 space-y-6">
        <h2 className="text-lg font-bold text-slate-900">Overview</h2>
        <div>
          <h3 className="text-sm font-bold text-slate-900 mb-4">Supplier Invoice</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            <Field label="Supplier Track ID">
              <input className={inputCls} value={detailSupplierTrackId} onChange={(e) => setDetailSupplierTrackId(e.target.value)} />
            </Field>
            <Field label="Supplier Invoice Amount">
              <input
                type="number"
                min={0}
                className={inputCls}
                value={detailSupplierInvoiceAmount}
                onChange={(e) => setDetailSupplierInvoiceAmount(e.target.value === "" ? "" : Number(e.target.value))}
              />
            </Field>
            <Field label="Supplier Payment Due Date">
              <DateInput value={detailSupplierPaymentDueDate} onChange={(iso) => setDetailSupplierPaymentDueDate(iso)} />
            </Field>
            <Field label="Supplier Paid Amount" hint="Total of the Supplier Payments tab's ledger — not editable here">
              <input className={inputCls} value={formatINR(supplierTotalPaid)} disabled />
            </Field>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <DocumentUpload label="Supplier Invoice" value={detailSupplierInvoiceUrl} onChange={setDetailSupplierInvoiceUrl} />
            <DocumentUpload label="Other Supplier Document" value={detailSupplierOtherDocumentUrl} onChange={setDetailSupplierOtherDocumentUrl} />
          </div>
          <div className="mt-4">
            <Field label="Notes">
              <textarea className={textareaCls} value={detailSupplierNotes} onChange={(e) => setDetailSupplierNotes(e.target.value)} rows={3} />
            </Field>
          </div>
          <button
            type="button"
            onClick={saveDetails}
            disabled={savingDetails}
            className="inline-flex items-center gap-2 mt-4 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
          >
            {savingDetails && <span className="inline-block w-4 h-4 border-2 border-white/70 border-t-transparent rounded-full animate-spin" />}
            {savingDetails ? "Saving…" : "Save Supplier Invoice"}
          </button>
        </div>
        <div>
          <h3 className="text-sm font-bold text-slate-900 mb-4">DMC Communication</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="DMC Name"><input className={inputCls} value={dmcName} onChange={(e) => setDmcName(e.target.value)} /></Field>
            <Field label="Email Sent Date"><DateInput value={dmcEmailSentDate} onChange={(iso) => setDmcEmailSentDate(iso)} /></Field>
            <Field label="Response"><input className={inputCls} value={dmcResponse} onChange={(e) => setDmcResponse(e.target.value)} /></Field>
            <Field label="Remarks"><input className={inputCls} value={dmcRemarks} onChange={(e) => setDmcRemarks(e.target.value)} /></Field>
          </div>
          <button type="button" onClick={saveDmc} disabled={savingDmc} className="inline-flex items-center gap-2 mt-4 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50">
            {savingDmc && <span className="inline-block w-4 h-4 border-2 border-white/70 border-t-transparent rounded-full animate-spin" />}
            {savingDmc ? "Saving…" : "Save DMC Details"}
          </button>
        </div>
      </div>
      )}

      {/* Remaining service tabs */}
      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
        <div className="flex items-center overflow-x-auto px-4 py-3 gap-1 bg-slate-50/60 border-b border-slate-200">
          {visibleTabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  active ? "bg-blue-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {t.label}
              </button>
            );
          })}
        </div>

        <div className="p-6">
          {tab === "costsheet" && canViewMaster && (
            <BookingCostSheet
              entries={booking.costSheet.map((c) => {
                const sellingPrice = d2dCostBySourceId.get(c.sourceId) ?? c.sellingPrice;
                return { ...c, sellingPrice, profit: sellingPrice - c.bookingCost };
              })}
              d2dCostBySourceId={d2dCostBySourceId}
              onSave={saveCostSheet}
            />
          )}

          {tab === "passengers" && (
            <TabSaveWrapper onSave={savePassengers} saving={savingPassengers} label="Save Passengers">
              <BookingPassengersEditor
                passengers={passengers}
                onChange={setPassengers}
                adults={detailAdults}
                childrenCount={detailChildren}
                infants={detailInfants}
              />
            </TabSaveWrapper>
          )}
          {tab === "flights" && (
            <TabSaveWrapper onSave={saveFlights} saving={savingFlights} label="Save Flights">
              <BookingFlightsEditor flights={flights} onChange={setFlights} />
            </TabSaveWrapper>
          )}
          {tab === "hotels" && (
            <TabSaveWrapper
              onSave={saveHotels}
              saving={savingHotels}
              label="Save Hotels"
              extra={
                <div className="flex flex-wrap items-center gap-2">
                  {(booking.hotels.length > 0 || booking.hotelVoucherIssuedAt) && (
                    <HotelVoucherControl
                      bookingId={id}
                      issuedAt={booking.hotelVoucherIssuedAt}
                      stale={booking.hotelVoucherStale}
                      hasUnsavedHotels={hotelsDirty}
                      onChange={(meta) => setBooking((prev) => (prev ? { ...prev, ...meta } : prev))}
                    />
                  )}
                  {booking.quotation && booking.quotation.hotelOptions.some((g) => g.hotels.length > 0) && (
                    <LoadFromQuotationButton onClick={loadHotelsFromQuotation} />
                  )}
                </div>
              }
            >
              <BookingHotelsEditor
                hotels={hotels}
                onChange={setHotels}
                costSheet={booking.costSheet}
                onBookedCostChange={updateBookedCost}
                onSettlementCostChange={updateSettlementCost}
                onSellingPriceChange={updateSellingPrice}
                quotationMeta={hotelQuotationMeta}
                currencyOptions={currencyOptions}
              />
            </TabSaveWrapper>
          )}
          {tab === "activities" && (
            <TabSaveWrapper
              onSave={saveActivities}
              saving={savingActivities}
              label="Save Activities"
              extra={booking.quotation && booking.quotation.activities.length > 0 ? (
                <LoadFromQuotationButton onClick={loadActivitiesFromQuotation} />
              ) : null}
            >
              <BookingActivitiesEditor
                bookingId={id}
                activities={activities}
                onChange={setActivities}
                costSheet={booking.costSheet}
                onBookedCostChange={updateBookedCost}
                onSettlementCostChange={updateSettlementCost}
                quotationMeta={activityQuotationMeta}
                currencyOptions={currencyOptions}
              />
            </TabSaveWrapper>
          )}
          {tab === "transfers" && (
            <TabSaveWrapper
              onSave={saveTransfers}
              saving={savingTransfers}
              label="Save Transfers"
              extra={booking.quotation && booking.quotation.transfers.length > 0 ? (
                <LoadFromQuotationButton onClick={loadTransfersFromQuotation} />
              ) : null}
            >
              <BookingTransfersEditor
                bookingId={id}
                transfers={transfers}
                onChange={setTransfers}
                costSheet={booking.costSheet}
                onBookedCostChange={updateBookedCost}
                onSettlementCostChange={updateSettlementCost}
                quotationMeta={transferQuotationMeta}
                currencyOptions={currencyOptions}
              />
            </TabSaveWrapper>
          )}
          {tab === "visa" && (
            <TabSaveWrapper onSave={saveVisas} saving={savingVisas} label="Save Visas">
              <BookingVisasEditor visas={visas} onChange={setVisas} />
            </TabSaveWrapper>
          )}
          {tab === "insurance" && (
            <TabSaveWrapper onSave={saveInsurances} saving={savingInsurances} label="Save Insurance">
              <BookingInsurancesEditor insurances={insurances} onChange={setInsurances} />
            </TabSaveWrapper>
          )}
          {tab === "payments" && (
            <BookingPayments
              customerPayments={booking.customerPayments}
              onAddCustomerPayment={addCustomerPayment}
              onRemoveCustomerPayment={removeCustomerPayment}
              totalPrice={totalPrice}
              onCreatePaymentLink={booking.status !== "Cancelled" && booking.lead ? () => setCreatingPaymentLink(true) : undefined}
            />
          )}
          {tab === "payments" && booking.lead && (
            <>
              <PaymentLinkDrawer
                open={creatingPaymentLink}
                onClose={() => setCreatingPaymentLink(false)}
                initialBooking={{ id: booking.id, code: trackingCode(booking.lead.seq) }}
                onCreated={(link, emailError) => {
                  setCreatingPaymentLink(false);
                  setViewingPaymentLink(link);
                  notify(emailError ?? "Payment link created", emailError ? "error" : "success");
                  reload();
                }}
              />
              <PaymentLinkReadyDrawer
                link={viewingPaymentLink}
                onClose={() => setViewingPaymentLink(null)}
                onChanged={(link) => {
                  setViewingPaymentLink(link);
                  reload();
                }}
              />
            </>
          )}
          {tab === "supplierpayments" && canViewMaster && (
            <SupplierPayments
              supplierPayments={booking.supplierPayments}
              onAddSupplierPayment={addSupplierPayment}
              onRemoveSupplierPayment={removeSupplierPayment}
              totalPrice={booking.supplierInvoiceAmount ? booking.supplierInvoiceAmount : undefined}
            />
          )}
          {tab === "documents" && (
            <BookingDocumentsTab
              bookingId={id}
              documents={booking.documents}
              onUpload={uploadDocument}
              onRemove={removeDocument}
              quotationId={booking.quotationId ?? null}
              shareUrl={shareUrl}
            />
          )}
          {tab === "chat" && (
            <BookingChatTab notes={booking.notes} onAddNote={addNote} authorName={booking.bookingExecutive ? `${booking.bookingExecutive.firstName} ${booking.bookingExecutive.lastName}` : "Team"} />
          )}
          {tab === "timeline" && <BookingTimelineTab events={booking.timeline} />}
        </div>
      </div>
    </div>
  );
}

/** Wraps a per-service editor with a persistent "Save" bar — the editor's onChange only touches local state, this is the only thing that hits the server. */
function TabSaveWrapper({
  children,
  onSave,
  saving,
  label,
  extra,
}: {
  children: ReactNode;
  onSave: () => void;
  saving: boolean;
  label: string;
  extra?: ReactNode;
}) {
  return (
    <div className="space-y-4">
      {extra && <div className="flex justify-end">{extra}</div>}
      {children}
      <div className="pt-2 border-t border-slate-100">
        <button type="button" onClick={onSave} disabled={saving} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50">
          {saving ? <span className="inline-block w-4 h-4 border-2 border-white/70 border-t-transparent rounded-full animate-spin" /> : <Save className="w-4 h-4" />} {saving ? "Saving…" : label}
        </button>
      </div>
    </div>
  );
}

/** Pulls the corresponding service list in from the linked Quotation — additive, never overwrites what's already here. */
function LoadFromQuotationButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100"
    >
      <Download className="w-3.5 h-3.5" /> Load from Quotation
    </button>
  );
}
