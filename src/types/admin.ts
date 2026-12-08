/**
 * Shared admin master-module types.
 * Mirrors the planned SQL schema so swapping localStorage for the .NET API
 * later is a 1:1 mapping.
 */

export type AuditColumns = {
  createdBy?: string;
  createdDate?: string;
  updatedBy?: string;
  updatedDate?: string;
  isDeleted?: boolean;
};

export type Status = "Active" | "Inactive";

/* -------------------------------------------------------------------------- */
/*  City Master (reusable across Destinations, Activities, Hotels, Transfers,  */
/*  Packages and Itinerary)                                                    */
/* -------------------------------------------------------------------------- */
export interface AdminCity extends AuditColumns {
  id: string;
  name: string;
  state?: string | null;
  country?: string | null;
  status: Status;
}

/* -------------------------------------------------------------------------- */
/*  Destination Master                                                         */
/* -------------------------------------------------------------------------- */
export interface AdminDestination extends AuditColumns {
  id: string;
  name: string;
  country: string;
  state?: string;
  /** @deprecated superseded by `cities` (multi-select, many-to-many). Left in place so existing records with a single legacy value aren't lost. */
  city?: string;
  /** Cities mapped to this destination, read from the DestinationCity join table. */
  cities?: AdminCity[];
  /** Write-side: full replacement set of city ids to save on create/update. */
  cityIds?: string[];
  slug: string;
  shortDescription: string;
  fullDescription: string;
  thumbnailImage: string;
  bannerImage: string;
  isPopular: boolean;
  displayOrder: number;
  seoTitle?: string;
  seoDescription?: string;
  importantNotes?: string;
  status: Status;
  isDomestic: boolean;
}

/* -------------------------------------------------------------------------- */
/*  Activity Master (reusable catalog — selected later from Quotation/Package/ */
/*  Itinerary Activities steps)                                                */
/* -------------------------------------------------------------------------- */
export interface AdminActivity extends AuditColumns {
  id: string;
  name: string;
  destinationId: string;
  /** Read-side: populated destination, including its own `cities` list (used to scope the City field). */
  destination?: AdminDestination | null;
  /** Cities mapped to this activity, read from the ActivityCity join table. Must be a subset of `destination.cities`. */
  cities?: AdminCity[];
  /** Write-side: full replacement set of city ids to save on create/update. */
  cityIds?: string[];
  description: string;
  imageUrl?: string | null;
  displayOrder: number;
  status: Status;
}

/* -------------------------------------------------------------------------- */
/*  Package / Campaign Master                                                  */
/* -------------------------------------------------------------------------- */
export type TravelType = "Family" | "Honeymoon" | "Adventure" | "Group" | "Solo";

export interface ActivityDetail {
  id: string;
  title: string;
  icon?: string;
}

export interface AdminPackage extends AuditColumns {
  id: string;
  name: string;
  destinationId: string;
  packageType: string;
  days: number;
  nights: number;
  startingPrice: number;
  offerPrice?: number;
  thumbnail: string;
  coverBanner: string;
  shortDescription: string;
  bestTimeToVisit?: string;
  travelTypes: TravelType[];
  isFeatured: boolean;
  isRecentlyViewed: boolean;
  isHeroCampaign: boolean;
  viewDetailsRedirect: string;
  slug: string;
  seoTitle?: string;
  seoDescription?: string;
  status: Status;
  gallery: string[];
  bookedByName?: string;
  bookedByCity?: string;
  bookedByAgo?: string;
  activities: ActivityDetail[];
  inclusionsText: string;
  exclusionsText: string;
  packageCost: number;
  platformFee: number;
  gstPercent: number;
  marginPrice: number;
  insurancePrice: number;
  noOfPersons?: number | null;
  pricePerPerson?: string | null;
}

/* -------------------------------------------------------------------------- */
/*  Itinerary Master                                                           */
/* -------------------------------------------------------------------------- */
export interface ItineraryDayDetail {
  id: string;
  dayNumber: number;
  title: string;
  description: string;
  activities: string[];
  mealsIncluded: string[];
  stayDetails: string;
  transportDetails: string;
  dayImage?: string;
  order: number;
}

export interface AdminItinerary extends AuditColumns {
  id: string;
  packageId: string;
  title: string;
  overview: string;
  totalDays: number;
  days: ItineraryDayDetail[];
  status: Status;
}

/* -------------------------------------------------------------------------- */
/*  Hotel Master                                                               */
/* -------------------------------------------------------------------------- */
export interface HotelStayDetail {
  id: string;
  /** Links back to the selected Hotel Master catalog entry — name/images/room/meal-plan options are sourced from there. */
  hotelMasterId?: string;
  name: string;
  images?: string[];
  roomType: string;
  mealPlan?: string;
  /** Read-only copy of the Hotel Master's amenities at time of selection — not editable per stay. */
  amenities?: string[];
  description: string;
}

export interface AdminHotel extends AuditColumns {
  id: string;
  packageId: string;
  hotels: HotelStayDetail[];
  status: Status;
}

/* -------------------------------------------------------------------------- */
/*  Transfer Master                                                            */
/* -------------------------------------------------------------------------- */
export interface TransferStopDetail {
  id: string;
  from: string;
  to: string;
  transferTypeId?: string;
}

export interface AdminTransfer extends AuditColumns {
  id: string;
  packageId: string;
  transfers: TransferStopDetail[];
  status: Status;
}

/** Standalone transfer type reference list (e.g. "Speedboat", "Private Car") — not linked to a package. */
export interface AdminTransferType extends AuditColumns {
  id: string;
  name: string;
  imageUrl?: string | null;
  status: Status;
}

/* -------------------------------------------------------------------------- */
/*  Hotel Master (searchable hotel catalog used by the Quotation Hotel step)   */
/* -------------------------------------------------------------------------- */
export interface AdminHotelMaster extends AuditColumns {
  id: string;
  name: string;
  destinationId?: string | null;
  destination?: AdminDestination | null;
  images: string[];
  description: string;
  category?: string | null;
  roomTypes: string[];
  mealPlans: string[];
  amenities: string[];
  googleMapUrl?: string | null;
  website?: string | null;
  status: Status;
}

/* -------------------------------------------------------------------------- */
/*  Employee Master                                                             */
/* -------------------------------------------------------------------------- */
export type EmploymentType = "Permanent" | "Contract" | "Intern";

export interface AdminEmployeeManagerOption {
  id: string;
  fullName: string;
  designation: string;
  employeeCode?: string;
}

/** The Employee's linked login account, if any — see AdminEmployee.userId. Role here is the real, enforced Role (see AdminRole), not a label. */
export interface AdminEmployeeLinkedUser {
  id: string;
  email: string;
  isActive: boolean;
  lastLogin?: string | null;
  role: { id: string; name: string; status: Status };
}

/**
 * aadhaarNumber/accountNumber are write-only — send them to create/update only when the
 * user is setting a new value. Reads always come back as aadhaarNumberMasked/accountNumberMasked
 * (e.g. "XXXX XXXX 1234"); the plaintext is only ever available via employeesApi.reveal().
 */
export interface AdminEmployee extends AuditColumns {
  id: string;
  seq: number;
  employeeCode: string;

  fullName: string;
  dateOfBirth?: string | null;
  gender: string;
  mobileNumber: string;
  personalEmail?: string | null;
  officialEmail?: string | null;
  profilePhotoUrl?: string | null;

  designation: string;
  department: string;
  branch: string;
  reportingManagerId?: string | null;
  reportingManager?: AdminEmployeeManagerOption | null;
  employmentType: EmploymentType;
  joiningDate?: string | null;
  confirmationDate?: string | null;
  status: Status;

  username?: string | null;
  userId?: string | null;
  user?: AdminEmployeeLinkedUser | null;
  lastLogin?: string | null;

  currentAddress: string;
  permanentAddress: string;
  city: string;
  state: string;
  pinCode: string;
  country: string;

  aadhaarNumberMasked: string;
  aadhaarNumber?: string;
  panNumber?: string | null;
  passportNumber?: string | null;
  drivingLicenceNumber?: string | null;
  /** Uploaded Aadhaar / PAN card file (image or PDF). */
  aadhaarCardUrl?: string | null;
  panCardUrl?: string | null;

  accountHolderName: string;
  bankName: string;
  bankBranchName: string;
  accountNumberMasked: string;
  accountNumber?: string;
  ifscCode: string;
  upiId?: string | null;
  salaryPaymentMode: PaymentMode;

  emergencyContactName: string;
  emergencyRelationship: string;
  emergencyMobile: string;
}

/** Fields an employee may change on their own record ("My Profile") — mirrors EmployeeSelfUpdateSchema.
 * aadhaarNumber/accountNumber are sent only when replacing the stored (encrypted) value. */
export type AdminEmployeeSelfUpdate = Partial<
  Pick<
    AdminEmployee,
    | "dateOfBirth" | "gender" | "mobileNumber" | "personalEmail" | "profilePhotoUrl"
    | "currentAddress" | "permanentAddress" | "city" | "state" | "pinCode" | "country"
    | "emergencyContactName" | "emergencyRelationship" | "emergencyMobile"
    | "aadhaarNumber" | "panNumber" | "passportNumber" | "drivingLicenceNumber" | "aadhaarCardUrl" | "panCardUrl"
    | "accountHolderName" | "bankName" | "bankBranchName" | "accountNumber" | "ifscCode" | "upiId"
  >
>;

export interface AdminEmployeeAuditLog {
  id: string;
  employeeId: string;
  action: string;
  field?: string | null;
  performedBy: string;
  performedAt: string;
}

/* -------------------------------------------------------------------------- */
/*  Payroll — manual monthly entry, no statutory auto-calculation              */
/* -------------------------------------------------------------------------- */
export type PayslipStatus = "Draft" | "Finalized";

export interface AdminPayslip {
  id: string;
  employeeId: string;
  year: number;
  month: number;

  basicSalary: number;
  hra: number;
  otherAllowances: number;
  bonus: number;
  pfDeduction: number;
  esiDeduction: number;
  professionalTax: number;
  tds: number;
  otherDeductions: number;

  pfNumber: string;
  esiNumber: string;
  notes: string;
  status: PayslipStatus;

  /** Derived, not stored — grossPay = earnings, totalDeductions = sum of deductions, netPay = the difference. */
  grossPay: number;
  totalDeductions: number;
  netPay: number;

  generatedBy: string;
  finalizedAt?: string | null;
  createdDate: string;
  updatedDate: string;
}

/* -------------------------------------------------------------------------- */
/*  Roster (attendance) — Present/Absent per employee per day, no shift types  */
/* -------------------------------------------------------------------------- */
/** LOP (loss of pay) and Holiday are Admin-only: employees can't self-mark or overwrite them. */
export type RosterStatus = "Present" | "Absent" | "LOP" | "Holiday";

export interface AdminRosterEmployeeRow {
  id: string;
  fullName: string;
  employeeCode: string;
  designation: string;
  department: string;
  /** date (YYYY-MM-DD) -> status, sparse — a missing key means unmarked. */
  days: Record<string, RosterStatus>;
  presentCount: number;
  absentCount: number;
  lopCount: number;
  holidayCount: number;
}

export interface AdminRosterGrid {
  year: number;
  month: number;
  daysInMonth: number;
  employees: AdminRosterEmployeeRow[];
  summary: { present: number; absent: number; lop: number; holiday: number };
}

export interface AdminMyRoster {
  year: number;
  month: number;
  daysInMonth: number;
  days: Record<string, RosterStatus>;
}

/* -------------------------------------------------------------------------- */
/*  Roles & Permissions                                                        */
/* -------------------------------------------------------------------------- */
/**
 * The app's real admin screens (see DepartmentTiles usage in src/app/admin/{page,pm,sales,finance}/page.tsx),
 * excluding placeholder department tiles with no href yet (CX, Roster, Ticketing, Report).
 * Policy labels today — Role.status is the only piece actually enforced (gates login);
 * per-module route gating is a separate follow-up, not yet wired to these flags.
 */
export type AdminModule =
  | "Dashboard"
  | "Destinations"
  | "Activities"
  | "Campaigns"
  | "TransferTypes"
  | "HotelMaster"
  | "CurrencyMaster"
  | "Employees"
  | "Roles"
  | "HeroSection"
  | "Reviews"
  | "EnquiryConfig"
  | "Leads"
  | "Quotations"
  | "Bookings"
  | "BookingsMaster"
  | "Payroll"
  | "SalesReports";

export interface AdminRolePermission {
  module: AdminModule;
  canView: boolean;
  canAdd: boolean;
  canEdit: boolean;
  canDelete: boolean;
}

export interface AdminRole {
  id: string;
  name: string;
  description: string;
  status: Status;
  permissions: AdminRolePermission[];
  createdAt?: string;
  updatedAt?: string;
}

export interface AdminRolePickerOption {
  id: string;
  name: string;
}

/* -------------------------------------------------------------------------- */
/*  Currency Master                                                            */
/* -------------------------------------------------------------------------- */
export interface AdminCurrency extends AuditColumns {
  id: string;
  code: string;
  name: string;
  exchangeRate: number;
  effectiveFrom: string;
  status: Status;
}

export interface AdminCurrencyRateHistory {
  id: string;
  currencyId: string;
  currencyCode: string;
  oldRate: number | null;
  newRate: number;
  effectiveFrom: string;
  changedBy?: string | null;
  changedDate: string;
}

/* -------------------------------------------------------------------------- */
/*  Hero Section                                                               */
/* -------------------------------------------------------------------------- */
export interface AdminHeroConfig extends AuditColumns {
  id: string;
  bannerText: string;
  subtitle: string;
  backgroundImage: string;
  backgroundVideo?: string;
  ctaPrimaryText: string;
  ctaPrimaryLink: string;
  ctaSecondaryText?: string;
  ctaSecondaryLink?: string;
  searchDropdownDestinationIds: string[];
  featuredCampaignIds: string[];
  status: Status;
}

/* -------------------------------------------------------------------------- */
/*  Customer Reviews                                                           */
/* -------------------------------------------------------------------------- */
export interface AdminReview extends AuditColumns {
  id: string;
  customerName: string;
  customerImage: string;
  rating: number;
  reviewText: string;
  taggedDestinationId?: string;
  taggedPackageId?: string;
  reviewDate: string;
  isFeatured: boolean;
  status: Status;
}

/* -------------------------------------------------------------------------- */
/*  Enquiry Configuration                                                      */
/* -------------------------------------------------------------------------- */
export interface AdminEnquiryConfig extends AuditColumns {
  id: string;
  destinationId: string;
  packageId?: string;
  preferredMonths: string[];
  budgetRanges: string[];
  travelTypes: TravelType[];
  maxTravelers: number;
  autoTagPackage: boolean;
  status: Status;
}

/* -------------------------------------------------------------------------- */
/*  Lead Management                                                            */
/* -------------------------------------------------------------------------- */
export type LeadSource = "Website" | "MetaAds" | "GoogleAds" | "SEO" | "WhatsApp" | "Referral" | "Manual";
export type LeadStatus = "New" | "Contacted" | "FollowUp" | "QuotationSent" | "PaymentPending" | "Won" | "Lost";
/** Staff-set label on a lead — separate from LeadStatus. Set from the lead form, and by a saved
 * Daily Lead Update (its Hot/Warm/Cold quality); never changed by status transitions. */
export type LeadType = "Hot" | "Warm" | "Cold" | "QuotationSent" | "Won";

export interface AdminLeadActivity {
  id: string;
  leadId: string;
  message: string;
  createdDate: string;
}

export interface AdminLead {
  id: string;
  seq: number;
  customerName: string;
  mobile: string;
  email?: string | null;
  companyName?: string | null;
  destinationId: string;
  destination?: AdminDestination;
  travelDate?: string | null;
  source: LeadSource;
  travellerCount?: number | null;
  adults?: number | null;
  children?: number | null;
  assignedToId?: string | null;
  assignedTo?: AdminSalesUser | null;
  remarks?: string | null;
  status: LeadStatus;
  leadType?: LeadType | null;
  activities?: AdminLeadActivity[];
  /** Customer-visible Bookings converted from this lead's quotation(s) — see /api/customer/vacations. */
  bookings?: { id: string; status: BookingStatus }[];
  createdDate: string;
  updatedDate: string;
}

export interface AdminSalesUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

/* -------------------------------------------------------------------------- */
/*  Lead Assignment Board                                                      */
/* -------------------------------------------------------------------------- */

export type LeadAssignmentMethod = "Manual" | "Reassign" | "BulkReassign" | "RoundRobin";

export interface AdminLeadBoardEmployee {
  id: string;
  userId: string;
  fullName: string;
  employeeCode: string;
  designation: string;
  rosterStatus: RosterStatus | null;
  assignedLeads: number;
  completedLeads: number;
  pendingLeads: number;
  capacity: number;
  utilization: number;
}

export interface AdminLeadBoardUnassignedLead {
  id: string;
  seq: number;
  customerName: string;
  destinationName: string;
  source: LeadSource;
  createdDate: string;
}

export interface AdminLeadBoardFeedEntry {
  id: string;
  leadId: string;
  fromUserName: string | null;
  toUserName: string;
  method: LeadAssignmentMethod;
  performedBy: string;
  createdDate: string;
}

export interface AdminLeadBoardRoundRobin {
  nextEmployeeId: string;
  nextEmployeeName: string;
  nextEmployeeDesignation: string;
  sequence: number;
  total: number;
  lastAssignedLeadSeq: number | null;
  lastAssignedToName: string | null;
  lastAssignedAt: string | null;
}

export interface AdminLeadBoard {
  date: string;
  summary: {
    employeesWorking: number;
    totalEmployees: number;
    newLeadsToday: number;
    assignedLeads: number;
    unassignedLeads: number;
    reassignedToday: number;
    employeesOnLeave: number;
  };
  employees: AdminLeadBoardEmployee[];
  unassignedLeadsList: AdminLeadBoardUnassignedLead[];
  feed: AdminLeadBoardFeedEntry[];
  roundRobin: AdminLeadBoardRoundRobin | null;
  workloadSummary: { wellBalanced: number; high: number; low: number };
  trend: { date: string; count: number }[];
}

/* -------------------------------------------------------------------------- */
/*  Quotation Builder                                                          */
/* -------------------------------------------------------------------------- */
export type QuotationComponentType = "Hotel" | "Transfer" | "Activity" | "Visa" | "Insurance" | "Flight";
export type QuotationStatus = "Draft" | "Sent" | "Accepted" | "Rejected" | "Expired";

export interface AdminQuotationItem {
  id?: string;
  /** Links this row back to its source hotel/activity/transfer id — set only for auto-generated Pricing rows, null for manual (Visa/Insurance/Flight) rows. */
  sourceId?: string | null;
  component: QuotationComponentType;
  detail: string;
  qty: number;
  cost: number;
  currencyCode?: string;
  foreignAmount?: number | null;
  exchangeRate?: number;
  sortOrder?: number;
}

/** Step 1 — customer-detail form input. Not persisted on Quotation directly; drives find-or-create-Lead. */
export interface QuotationCustomerInput {
  customerName: string;
  mobile: string;
  email?: string | null;
  companyName?: string | null;
}

/** Step 2 — one itinerary day (manual entry or copied in from a Campaign template). */
export interface QuotationItineraryDay {
  id: string;
  dayNumber: number;
  title: string;
  description: string;
  images: string[];
  meals: string[];
  notes: string;
}

/** Step 3 — one hotel selected (from Hotel Master) within a hotel option group. */
export interface QuotationHotelSelection {
  id: string;
  hotelMasterId?: string | null;
  hotelName: string;
  images: string[];
  description: string;
  category?: string | null;
  roomType: string;
  mealPlan: string;
  amenities: string[];
  googleMapUrl?: string | null;
  website?: string | null;
  checkIn: string;
  checkOut: string;
  rooms: number;
  nights: number;
}

export type QuotationHotelOptionLabel = "Option A" | "Option B" | "Option C";

export interface QuotationHotelOptionGroup {
  id: string;
  label: QuotationHotelOptionLabel;
  hotels: QuotationHotelSelection[];
}

export type QuotationLineStatus = "Included" | "Optional" | "Excluded";

/** Step 4 — one transfer leg. */
export interface QuotationTransferItem {
  id: string;
  /** Transfer Type Master this line is linked to. Its image loads into `images` on selection. */
  transferTypeId?: string | null;
  name: string;
  description: string;
  images: string[];
  pickupLocation: string;
  dropLocation: string;
  vehicleType: string;
  mode: "Private" | "SIC";
  transferDate: string;
  duration: string;
  pickupTime: string;
  dropTime: string;
  status: QuotationLineStatus;
  notes: string;
}

/** Step 5 — one activity. */
export interface QuotationActivityItem {
  id: string;
  /** Activity Master this line is linked to. Name/description/images are read-only, sourced from this record. */
  activityMasterId?: string | null;
  name: string;
  description: string;
  images: string[];
  activityDate: string;
  duration: string;
  reportingTime: string;
  activityTime: string;
  pax: number;
  notes: string;
}

/** id+name pair returned by the `view=options` dropdown endpoints (destinations, campaigns). */
export interface AdminOption {
  id: string;
  name: string;
}

/** Table-sized quotation row from `view=summary` — everything the all-quotations table renders,
 * without the heavy itineraryDays/hotelOptions/transfers/activities JSON columns. */
export interface AdminQuotationSummary {
  id: string;
  seq: number;
  leadId: string;
  destinationId: string;
  campaignId?: string | null;
  status: QuotationStatus;
  marginPercent: number;
  gstPercent: number;
  travelDate?: string | null;
  travelEndDate?: string | null;
  validUntil?: string | null;
  createdDate: string;
  updatedDate: string;
  lead?: { id: string; seq: number; customerName: string; mobile: string };
  destination?: { id: string; name: string };
  /** Full ordered destination list — see AdminQuotation.destinations. */
  destinations?: { destinationId: string; destination?: AdminOption }[];
  items: { qty: number; cost: number }[];
  isLocked?: boolean;
  unlockRequestedAt?: string | null;
}

/** Admin lock state of a quotation (Lock/Unlock toggle on the Booking screen). */
export interface AdminQuotationLock {
  isLocked: boolean;
  lockedAt?: string | null;
  lockedBy?: string | null;
  unlockRequestedAt?: string | null;
  unlockRequestedBy?: string | null;
}

export interface AdminQuotationUnlockRequestNotification {
  quotationId: string;
  code: string;
  customerName: string;
  requestedBy: string;
  requestedAt: string;
  bookingId: string | null;
}

export interface AdminQuotation extends Partial<AdminQuotationLock> {
  id: string;
  seq: number;
  leadId: string;
  lead?: AdminLead;
  /** Primary destination — always the first entry of `destinations`. */
  destinationId: string;
  destination?: AdminDestination;
  /** Full ordered destination list (multi-destination trips). May be empty on rows the API
   * didn't project it for — fall back to `destinationId`/`destination`. */
  destinations?: { destinationId: string; destination?: AdminOption }[];
  campaignId?: string | null;
  campaign?: AdminPackage | null;
  marginPercent: number;
  gstPercent: number;
  status: QuotationStatus;
  shareToken?: string | null;
  pdfGeneratedAt?: string | null;

  // Step 1 — Trip / Traveller / Other details
  departureDate?: string | null;
  travelDate?: string | null;
  travelEndDate?: string | null;
  days?: number | null;
  nights?: number | null;
  adults: number;
  children: number;
  infants: number;
  salesExecutiveId?: string | null;
  salesExecutive?: AdminSalesUser | null;
  source?: LeadSource | null;
  validUntil?: string | null;
  internalNotes?: string | null;

  // Steps 2–5 — content modules
  itineraryMode: "template" | "custom";
  itineraryDays: QuotationItineraryDay[];
  hotelOptions: QuotationHotelOptionGroup[];
  transfers: QuotationTransferItem[];
  activities: QuotationActivityItem[];

  // Step 6 — Inclusions / Exclusions
  inclusionsText: string;
  exclusionsText: string;

  // Step 7 — Pricing
  includeChildCosting: boolean;
  advanceAmount: number;

  items: AdminQuotationItem[];
  /** Non-deleted Bookings already converted from this Quotation — see "Convert into Booking" in QuotationBuilder. */
  bookings?: { id: string; status: BookingStatus }[];
  createdDate: string;
  updatedDate: string;
}

/* -------------------------------------------------------------------------- */
/*  Booking Module                                                             */
/* -------------------------------------------------------------------------- */
export type BookingStatus = "Won" | "Booked" | "OnTrip" | "Completed" | "Cancelled";
export type BookingDocumentType = "Passport" | "Visa" | "Aadhaar" | "PAN" | "PassportPhoto" | "Other" | "FlightTicket" | "Insurance";
export type BookingServiceType = "Flight" | "Hotel" | "Activity" | "Transfer" | "Visa" | "Insurance";
export type CostSheetStatus = "Pending" | "Confirmed" | "Invoiced" | "Settled";
export type TourType = "Private" | "SIC";
export type VisaProcessStatus = "Applied" | "Approved" | "Rejected" | "Issued";
export type PaymentMode = "Cash" | "BankTransfer" | "Card" | "UPI" | "Cheque" | "Other";
export type SettlementStatus = "Pending" | "Settled" | "Partial";
export type PassengerType = "Adult" | "Child" | "Infant";
export type PassengerGender = "Male" | "Female" | "Other";

export interface AdminBookingDocument {
  id: string;
  type: BookingDocumentType;
  url: string;
  description?: string | null;
  uploadedDate: string;
}

/* FRD §4 — Flight */
export interface AdminBookingFlight {
  id?: string;
  airline: string;
  flightNumber: string;
  pnr: string;
  ticketNumber: string;
  fromLocation: string;
  toLocation: string;
  departureAt?: string | null;
  arrivalAt?: string | null;
  cabinClass: string;
  baggage: string;
  meal: string;
  supplier: string;
  ticketUrl?: string | null;
  voucherUrl?: string | null;
  sortOrder?: number;
}

/* FRD §5 — Hotel */
export interface AdminBookingHotel {
  id?: string;
  hotelName: string;
  hotelCategory: string;
  checkIn?: string | null;
  checkOut?: string | null;
  nights: number;
  rooms: number;
  roomCategory: string;
  roomType: string;
  mealPlan: string;
  occupancy: string;
  amenities: string[];
  hotelAddress: string;
  googleMapLink?: string | null;
  hotelContactNumber: string;
  supplier: string;
  voucherUrl?: string | null;
  bookedCurrency: string;
  paymentMode: PaymentMode;
  bookingDate?: string | null;
  bookingPnr: string;
  updatedBy: string;
  sortOrder?: number;
}

/* FRD §6 — Activity */
/** One traveller on the booking — Name/Age/Gender/Contact Number. */
export interface AdminBookingPassenger {
  id?: string;
  paxType: PassengerType;
  name: string;
  age?: number | null;
  gender: PassengerGender;
  contactNumber: string;
  sortOrder?: number;
}

export interface AdminBookingActivity {
  id?: string;
  activityName: string;
  activityDate?: string | null;
  activityTime: string;
  duration: string;
  tourType: TourType;
  pickupIncluded: boolean;
  pickupTime: string;
  pax: number;
  supplier: string;
  voucherUrl?: string | null;
  invoiceUrl?: string | null;
  bookedCurrency: string;
  paymentMode: PaymentMode;
  bookingDate?: string | null;
  bookingPnr: string;
  updatedBy: string;
  sortOrder?: number;
}

/* FRD §7 — Transfer */
export interface AdminBookingTransfer {
  id?: string;
  transferType: string;
  vehicleType: string;
  mode: TourType;
  pickupAt?: string | null;
  pickupLocation: string;
  dropLocation: string;
  driverName: string;
  driverMobile: string;
  vehicleNumber: string;
  supplier: string;
  voucherUrl?: string | null;
  invoiceUrl?: string | null;
  bookedCurrency: string;
  paymentMode: PaymentMode;
  bookingDate?: string | null;
  bookingPnr: string;
  updatedBy: string;
  sortOrder?: number;
}

/* FRD §8 — Visa */
export interface AdminBookingVisa {
  id?: string;
  country: string;
  visaType: string;
  visaNumber: string;
  applicationDate?: string | null;
  issueDate?: string | null;
  expiryDate?: string | null;
  status: VisaProcessStatus;
  supplier: string;
  visaCopyUrl?: string | null;
  sortOrder?: number;
}

/* FRD §9 — Insurance */
export interface AdminBookingInsurance {
  id?: string;
  insuranceCompany: string;
  policyNumber: string;
  planName: string;
  coverageAmount: number;
  travelStartDate?: string | null;
  travelEndDate?: string | null;
  policyPdfUrl?: string | null;
  sortOrder?: number;
}

/** FRD §3 — Cost Sheet. `profit` is computed (sellingPrice - bookingCost), never stored. */
export interface AdminBookingCostSheetEntry {
  id: string;
  serviceType: BookingServiceType;
  sourceId: string;
  supplierName: string;
  serviceName: string;
  bookingCost: number;
  settlementCost: number;
  sellingPrice: number;
  profit: number;
  status: CostSheetStatus;
  remarks?: string | null;
  sortOrder?: number;
}

export interface AdminBookingCustomerPayment {
  id?: string;
  paymentDate: string;
  paymentMode: PaymentMode;
  amount: number;
  transactionReference?: string | null;
  referenceImageUrl?: string | null;
  remarks?: string | null;
  createdDate?: string;
}

export interface AdminBookingSupplierPayment {
  id?: string;
  supplierName: string;
  paymentDate: string;
  amount: number;
  paymentMode: PaymentMode;
  transactionReference?: string | null;
  referenceImageUrl?: string | null;
  settlementStatus: SettlementStatus;
  createdDate?: string;
}

/** One row of the Admin-only "Supplier Payments Due" account-menu alert — see listSupplierPaymentsDue(). */
export interface AdminSupplierPaymentDueNotification {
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

/** One row of the "Customer Departures" account-menu alert — see listCustomerDeparturesDue(). */
export interface AdminCustomerDepartureDueNotification {
  bookingId: string;
  bookingCode: string;
  customerName: string;
  destinationName: string;
  travelDate: string;
  tripEndDate: string;
  daysUntilDeparture: number;
  onTrip: boolean;
  statusLabel: string;
}

/** Google Sheet mirrors of Leads + Bookings (see sheetSyncService). */
export type AdminSheetTarget = "leads" | "bookings";

export interface AdminSheetSyncStatus {
  configured: boolean;
  leadsSheetUrl: string | null;
  bookingsSheetUrl: string | null;
}

export interface AdminSheetSyncResult {
  syncedAt: string;
  rows: Partial<Record<AdminSheetTarget, number>>;
}

export interface AdminBookingTimelineEvent {
  id: string;
  message: string;
  createdDate: string;
}

export interface AdminBookingNote {
  id?: string;
  authorName: string;
  message: string;
  createdDate?: string;
}

/** A booking's linked quotation — marginPercent is stripped server-side for viewers without BookingsMaster. */
export type AdminBookingQuotation = Omit<AdminQuotation, "marginPercent"> & { marginPercent?: number };

/** One line of the "quotation has been updated" prompt on a booking. */
export interface QuotationChange {
  section: "Trip" | "Hotels" | "Activities" | "Transfers" | "Pricing" | "Other";
  text: string;
}

export interface QuotationChangeStatus {
  quotationChanged: boolean;
  quotationChanges?: QuotationChange[] | null;
}

export interface AdminBooking {
  id: string;
  seq: number;
  leadId: string;
  lead?: AdminLead;
  quotationId?: string | null;
  quotation?: AdminBookingQuotation | null;
  destinationId: string;
  destination?: AdminDestination;
  travelDate?: string | null;
  adults: number;
  children: number;
  infants: number;
  bookingExecutiveId?: string | null;
  bookingExecutive?: AdminSalesUser | null;
  customerSupportId?: string | null;
  customerSupport?: AdminSalesUser | null;
  totalAmount: number;
  /** Server-computed: the linked quotation's deal price (cost + margin + GST), else Total Amount; null when neither is set. */
  dealPrice?: number | null;
  status: BookingStatus;
  remarks?: string | null;
  supplierTrackId?: string | null;
  supplierInvoiceAmount?: number | null;
  supplierPaymentDueDate?: string | null;
  supplierInvoiceUrl?: string | null;
  supplierOtherDocumentUrl?: string | null;
  supplierNotes?: string | null;
  dmcName?: string | null;
  dmcEmailSentDate?: string | null;
  dmcResponse?: string | null;
  dmcRemarks?: string | null;
  /** Set once a Hotel Voucher has been generated; cleared when it's removed to regenerate. */
  hotelVoucherIssuedAt?: string | null;
  /** True when hotel/guest/reference data changed after the voucher was issued. */
  hotelVoucherStale?: boolean;
  /** Set once a Payment Receipt has been generated; cleared when it's removed to regenerate. */
  paymentReceiptIssuedAt?: string | null;
  /** True when payments/trip details changed after the receipt was issued. */
  paymentReceiptStale?: boolean;
  /** True when the linked quotation was edited since this booking last synced to it (or chose to keep it as-is). */
  quotationChanged?: boolean;
  /** What changed in the linked quotation since the last sync; null when unknown (synced before change tracking). */
  quotationChanges?: QuotationChange[] | null;
  documents: AdminBookingDocument[];
  passengers: AdminBookingPassenger[];
  flights: AdminBookingFlight[];
  hotels: AdminBookingHotel[];
  activities: AdminBookingActivity[];
  transfers: AdminBookingTransfer[];
  visas: AdminBookingVisa[];
  insurances: AdminBookingInsurance[];
  costSheet: AdminBookingCostSheetEntry[];
  customerPayments: AdminBookingCustomerPayment[];
  supplierPayments: AdminBookingSupplierPayment[];
  timeline: AdminBookingTimelineEvent[];
  notes: AdminBookingNote[];
  createdDate: string;
  updatedDate: string;
}

export type EmailRecipientType = "Customer" | "Supplier";

export interface AdminBookingEmailDraft {
  recipientType: EmailRecipientType;
  toEmail: string;
  cc: string;
  bcc: string;
  subject: string;
  bodyHtml: string;
  updatedDate?: string;
}

/* -------------------------------------------------------------------------- */
/*  Standard API response shape                                                */
/* -------------------------------------------------------------------------- */
export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

/** Admin home dashboard — see src/services/dashboardService.ts for how each figure is computed. */
export interface AdminDashboardKpi {
  value: number;
  /** vs. the equal-length period before this one; null when the prior period was 0 (no % to show). */
  changePct: number | null;
}

export interface AdminDashboardTrendPoint {
  date: string;
  count: number;
}

/** Dashboard "Employee Points" leaderboard — 1 point per ₹500 of booking margin, credited to the
 * quotation's Sales Executive, for bookings created in `month` (YYYY-MM, India time). */
export interface AdminEmployeePoints {
  month: string;
  pointValueInr: number;
  rows: { userId: string; name: string; bookings: number; points: number }[];
  /** Bookings that month with no quotation / Sales Executive — earn no one points. */
  unassignedBookings: number;
}

export interface AdminDashboardOverview {
  kpis: {
    leads: AdminDashboardKpi;
    quotations: AdminDashboardKpi;
    bookings: AdminDashboardKpi;
    conversionRate: AdminDashboardKpi;
    /** Profit = deal price (quotation-derived) minus Supplier Invoice Amount, summed across bookings created in the period. */
    profit: AdminDashboardKpi;
  };
  trend: {
    days: number;
    leads: AdminDashboardTrendPoint[];
    quotations: AdminDashboardTrendPoint[];
    bookings: AdminDashboardTrendPoint[];
  };
  leadsBySource: { source: LeadSource; count: number }[];
  topDestinations: { destinationId: string; name: string; count: number; pctOfMax: number }[];
  /** Empty for non-Admin viewers — see the route's includeEmployeePerformance gate. */
  employeePerformance: { userId: string; name: string; leads: number; quotations: number; bookings: number; conversionRate: number }[];
  bookingsByMonth: { month: string; count: number }[];
  bookingStatus: { status: BookingStatus; count: number }[];
  followUps: { id: string; customerName: string; destinationName: string; mobile: string; updatedDate: string }[];
}

/* Online payment links (Omniware) — see src/services/paymentGatewayService.ts */
export type GatewayPaymentStatus = "Pending" | "Success" | "Failed" | "Cancelled" | "Expired";
export type PaymentLinkMethod = "UPI" | "Card" | "NetBanking" | "Wallet";

export interface AdminPaymentLink {
  id: string;
  bookingId: string | null;
  bookingCode: string | null;
  bookingDestination: string | null;
  orderId: string;
  amount: number;
  description: string;
  paymentMethods: PaymentLinkMethod[];
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  customerCity: string;
  customerZip: string;
  status: GatewayPaymentStatus;
  source: "Customer" | "Staff";
  createdByName: string | null;
  lastEmailedAt: string | null;
  paymentUrl: string | null;
  expiresAt: string | null;
  gatewayTransactionId: string | null;
  gatewayPaymentMode: string | null;
  gatewayPaymentChannel: string | null;
  responseCode: number | null;
  responseMessage: string | null;
  customerPaymentId: string | null;
  createdDate: string;
  updatedDate: string;
}

export interface PaymentLinkSummary {
  collectedThisMonth: number;
  collectedThisMonthCount: number;
  awaitingAmount: number;
  awaitingCount: number;
  unpaidCount: number;
}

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

export interface PaymentLinkCreatePayload {
  bookingId?: string | null;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  customerCity: string;
  customerZip: string;
  amount: number;
  expiryInMinutes: number;
  description: string;
  paymentMethods: PaymentLinkMethod[];
  sendEmail: boolean;
}

/* Daily lead reports — My Leads Today / Evening Report / TL Review / Marketing Review.
 * See src/services/salesReportService.ts. All dates are India-time yyyy-mm-dd days. */
export type LeadCallStatus = "Quoted" | "FollowUp" | "NotReachable" | "Converted" | "NotInterested";
export type LeadQuality = "Hot" | "Warm" | "Cold";

export interface AdminLeadDailyUpdate {
  callStatus: LeadCallStatus;
  quality: LeadQuality;
  quotationSent: boolean;
  /** "YYYY-MM" */
  travelMonth: string | null;
  budgetPerPerson: number | null;
  nextFollowUpDate: string | null;
  remarks: string;
  updatedDate: string;
}

export interface AdminLeadDailyUpdatePayload {
  callStatus: LeadCallStatus | "";
  quality: LeadQuality | "";
  quotationSent: boolean;
  travelMonth: string;
  budgetPerPerson: string;
  nextFollowUpDate: string;
  remarks: string;
}

export interface AdminMyLeadRow {
  id: string;
  code: string;
  customerName: string;
  mobile: string;
  source: LeadSource;
  status: LeadStatus;
  destinationName: string;
  /** Report group — the destination name, or "Domestic" for every domestic destination. */
  group: string;
  travelDate: string | null;
  update: AdminLeadDailyUpdate | null;
}

export interface AdminMyLeadsToday {
  date: string;
  leads: AdminMyLeadRow[];
}

export interface SalesReportCounts {
  attended: number;
  hot: number;
  warm: number;
  cold: number;
  quotationSent: number;
}

export interface SalesReportGroupRow extends SalesReportCounts {
  group: string;
}

export interface AdminEveningReport {
  date: string;
  userName: string;
  totals: SalesReportCounts;
  byGroup: SalesReportGroupRow[];
  report: { remarks: string; submittedAt: string } | null;
}

export interface AdminTeamReviewRow extends SalesReportCounts {
  userId: string;
  name: string;
  /** The salesperson's evening report remarks; null if they haven't submitted that day. */
  remarks: string | null;
  submittedAt: string | null;
}

export interface AdminTeamReview {
  date: string;
  rows: AdminTeamReviewRow[];
  totals: SalesReportCounts;
  review: { comments: string; reviewedBy: string; reviewedAt: string } | null;
}

export interface AdminMarketingReview {
  date: string;
  days: (SalesReportCounts & { date: string })[];
  byGroup: SalesReportGroupRow[];
  totals: SalesReportCounts;
}
