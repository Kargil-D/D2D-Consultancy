import { z } from "zod";

const LeadSourceEnum = z.enum([
  "Website",
  "MetaAds",
  "GoogleAds",
  "SEO",
  "WhatsApp",
  "Referral",
  "Manual",
]);

const LeadStatusEnum = z.enum([
  "New",
  "Contacted",
  "FollowUp",
  "QuotationSent",
  "PaymentPending",
  "Won",
  "Lost",
]);

const LeadTypeEnum = z.enum(["Hot", "Warm", "Cold", "QuotationSent", "Won"]);

export const LeadCreateSchema = z.object({
  customerName: z.string().min(1),
  mobile: z.string().min(1),
  email: z.preprocess((v) => (v === "" ? undefined : v), z.string().email().optional().nullable()),
  destinationId: z.string().min(1),
  travelDate: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.date().optional().nullable()),
  source: LeadSourceEnum,
  travellerCount: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().int().optional().nullable()),
  adults: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().int().optional().nullable()),
  children: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().int().optional().nullable()),
  assignedToId: z.preprocess((v) => (v === "" ? undefined : v), z.string().optional().nullable()),
  remarks: z.string().optional().nullable(),
  // "" clears it (the form's "Select" option).
  leadType: z.preprocess((v) => (v === "" ? null : v), LeadTypeEnum.optional().nullable()),
  /** Lead Creation Date as a calendar day (yyyy-mm-dd) — staff can back-date an enquiry received earlier.
   * Kept as the raw day string; leadService turns it into a timestamp (see resolveLeadCreatedDate). */
  createdDate: z.preprocess(
    (v) => (v === "" || v === null ? undefined : v),
    z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Lead creation date must be a valid date")
      .refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)), "Lead creation date must be a valid date")
      .optional(),
  ),
});

export const LeadUpdateSchema = LeadCreateSchema.partial();

const optionalDay = z.preprocess(
  (v) => (v === "" || v === null ? undefined : v),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Dates must be YYYY-MM-DD").optional(),
);

/** Leads list column filters (query string). Date ranges are inclusive calendar days. */
export const LeadListFilterSchema = z.object({
  destinationId: z.preprocess((v) => (v === "" || v === null ? undefined : v), z.string().optional()),
  leadType: z.preprocess((v) => (v === "" || v === null ? undefined : v), LeadTypeEnum.optional()),
  createdFrom: optionalDay,
  createdTo: optionalDay,
  travelFrom: optionalDay,
  travelTo: optionalDay,
});

export const LeadStatusUpdateSchema = z.object({
  status: LeadStatusEnum,
});

export type LeadCreate = z.infer<typeof LeadCreateSchema>;
export type LeadUpdate = z.infer<typeof LeadUpdateSchema>;
export type LeadStatusUpdate = z.infer<typeof LeadStatusUpdateSchema>;
