import { z } from "zod";

const QuotationComponentEnum = z.enum(["Hotel", "Transfer", "Activity", "Visa", "Insurance", "Flight"]);
const LeadSourceEnum = z.enum(["Website", "MetaAds", "GoogleAds", "SEO", "WhatsApp", "Referral", "Manual"]);
const LineStatusEnum = z.enum(["Included", "Optional", "Excluded"]);

const QuotationItemSchema = z.object({
  id: z.string().optional(), // present when editing an existing row
  sourceId: z.string().optional().nullable(),
  component: QuotationComponentEnum,
  detail: z.string().optional().default(""),
  qty: z.coerce.number().int().min(1).default(1),
  cost: z.coerce.number().min(0).default(0),
  currencyCode: z.string().trim().toUpperCase().optional().default("INR"),
  foreignAmount: z.coerce.number().min(0).optional().nullable(),
  exchangeRate: z.coerce.number().positive().optional().default(1),
  sortOrder: z.coerce.number().int().default(0),
});

/** Step 1 — customer-detail form input, used to find-or-create the linked Lead. */
const QuotationCustomerSchema = z.object({
  customerName: z.string().trim().min(1),
  mobile: z.string().trim().min(1),
  email: z.string().trim().email().optional().nullable().or(z.literal("")),
  companyName: z.string().trim().optional().nullable(),
});

/** Step 2 — one itinerary day. */
const QuotationItineraryDaySchema = z.object({
  id: z.string(),
  dayNumber: z.coerce.number().int().min(1),
  title: z.string().optional().default(""),
  description: z.string().optional().default(""),
  images: z.array(z.string()).optional().default([]),
  meals: z.array(z.string()).optional().default([]),
  notes: z.string().optional().default(""),
});

/** Step 3 — one hotel selected from Hotel Master within an option group. */
const QuotationHotelSelectionSchema = z.object({
  id: z.string(),
  hotelMasterId: z.string().optional().nullable(),
  hotelName: z.string().optional().default(""),
  images: z.array(z.string()).optional().default([]),
  description: z.string().optional().default(""),
  category: z.string().optional().nullable(),
  roomType: z.string().optional().default(""),
  mealPlan: z.string().optional().default(""),
  amenities: z.array(z.string()).optional().default([]),
  googleMapUrl: z.string().optional().nullable(),
  website: z.string().optional().nullable(),
  checkIn: z.string().optional().default(""),
  checkOut: z.string().optional().default(""),
  rooms: z.coerce.number().int().min(1).default(1),
  nights: z.coerce.number().int().min(0).default(1),
});

const QuotationHotelOptionGroupSchema = z.object({
  id: z.string(),
  label: z.enum(["Option A", "Option B", "Option C"]),
  hotels: z.array(QuotationHotelSelectionSchema).default([]),
});

/** Step 4 — one transfer leg. */
const QuotationTransferItemSchema = z.object({
  id: z.string(),
  transferTypeId: z.string().optional().nullable(),
  name: z.string().optional().default(""),
  description: z.string().optional().default(""),
  images: z.array(z.string()).optional().default([]),
  pickupLocation: z.string().optional().default(""),
  dropLocation: z.string().optional().default(""),
  vehicleType: z.string().optional().default(""),
  mode: z.enum(["Private", "SIC"]).default("Private"),
  transferDate: z.string().optional().default(""),
  duration: z.string().optional().default(""),
  pickupTime: z.string().optional().default(""),
  dropTime: z.string().optional().default(""),
  status: LineStatusEnum.default("Included"),
  notes: z.string().optional().default(""),
});

/** Step 5 — one activity. */
const QuotationActivityItemSchema = z.object({
  id: z.string(),
  activityMasterId: z.string().optional().nullable(),
  name: z.string().optional().default(""),
  description: z.string().optional().default(""),
  images: z.array(z.string()).optional().default([]),
  activityDate: z.string().optional().default(""),
  duration: z.string().optional().default(""),
  reportingTime: z.string().optional().default(""),
  activityTime: z.string().optional().default(""),
  pax: z.coerce.number().int().min(0).default(1),
  notes: z.string().optional().default(""),
});

const QuotationFieldsSchema = z.object({
  // Step 1 — Customer Details (drives find-or-create-Lead; not persisted verbatim on Quotation)
  customer: QuotationCustomerSchema,
  /** Primary destination — always the first of `destinationIds` (Lead/Booking/hero image use it). */
  destinationId: z.string().min(1),
  /** Full ordered destination list for multi-destination trips; the service puts `destinationId`
   * first and de-duplicates. Omitted (older clients/partial auto-saves) leaves the list untouched. */
  destinationIds: z.array(z.string().min(1)).max(20).optional(),
  campaignId: z.preprocess((v) => (v === "" ? undefined : v), z.string().optional().nullable()),

  // Step 1 — Trip / Traveller / Other details
  departureDate: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.date().optional().nullable()),
  travelDate: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.date().optional().nullable()),
  travelEndDate: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.date().optional().nullable()),
  days: z.coerce.number().int().min(0).optional().nullable(),
  nights: z.coerce.number().int().min(0).optional().nullable(),
  adults: z.coerce.number().int().min(1).default(1),
  children: z.coerce.number().int().min(0).default(0),
  infants: z.coerce.number().int().min(0).default(0),
  salesExecutiveId: z.preprocess((v) => (v === "" ? undefined : v), z.string().optional().nullable()),
  source: z.preprocess((v) => (v === "" ? undefined : v), LeadSourceEnum.optional().nullable()),
  validUntil: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.date().optional().nullable()),
  internalNotes: z.string().optional().nullable(),

  // Pricing (unchanged)
  marginPercent: z.coerce.number().min(0).default(0),
  gstPercent: z.coerce.number().min(0).default(5),
  items: z.array(QuotationItemSchema).default([]),

  // Steps 2–5 — content modules
  itineraryMode: z.enum(["template", "custom"]).default("custom"),
  itineraryDays: z.array(QuotationItineraryDaySchema).default([]),
  hotelOptions: z.array(QuotationHotelOptionGroupSchema).default([]),
  transfers: z.array(QuotationTransferItemSchema).default([]),
  activities: z.array(QuotationActivityItemSchema).default([]),

  // Step 6 — Inclusions / Exclusions
  inclusionsText: z.string().optional().default(""),
  exclusionsText: z.string().optional().default(""),

  // Step 7 — Pricing
  includeChildCosting: z.boolean().default(false),
  advanceAmount: z.coerce.number().min(0).default(0),
});

/** Edits reuse the plain (unrefined) field shape — an existing quotation's travel date lapsing
 * into the past as real time moves on shouldn't lock out saving unrelated edits (pricing, notes,
 * etc.) to that record. */
export const QuotationUpdateSchema = QuotationFieldsSchema.partial();

/** True when `d` is strictly after today (UTC midnight, matching how z.coerce.date() parses a
 * plain "YYYY-MM-DD" input), or when no date was given at all — an absent date isn't this
 * check's concern. */
function isStrictlyFutureDate(d: Date | null | undefined): boolean {
  if (!d) return true;
  const now = new Date();
  const todayUtcMidnight = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return d.getTime() > todayUtcMidnight;
}

/** New quotations must have future travel dates (see QuotationUpdateSchema for why edits don't
 * carry this same check). */
export const QuotationCreateSchema = QuotationFieldsSchema.refine((data) => isStrictlyFutureDate(data.travelDate), {
  message: "Travel date must be after today",
  path: ["travelDate"],
}).refine((data) => isStrictlyFutureDate(data.travelEndDate), {
  message: "Travel end date must be after today",
  path: ["travelEndDate"],
});

/** Admin's Lock/Unlock toggle on the Booking screen. */
export const QuotationLockSchema = z.object({ locked: z.boolean() });

export type QuotationCreate = z.infer<typeof QuotationFieldsSchema>;
export type QuotationUpdate = z.infer<typeof QuotationUpdateSchema>;
export type QuotationItemInput = z.infer<typeof QuotationItemSchema>;
