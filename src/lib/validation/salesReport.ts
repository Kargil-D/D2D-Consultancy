import { z } from "zod";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Dates must be YYYY-MM-DD");
const optionalDay = z.preprocess((v) => (v === "" || v === null ? undefined : v), day.optional());

/** One lead's "Review" panel on My Leads Today. Always saved against today (India time). */
export const LeadDailyUpdateSchema = z.object({
  callStatus: z.enum(["Quoted", "FollowUp", "NotReachable", "Converted", "NotInterested"], { message: "Call status is required" }),
  quality: z.enum(["Hot", "Warm", "Cold"], { message: "Lead quality is required" }),
  quotationSent: z.coerce.boolean().default(false),
  travelMonth: z.preprocess(
    (v) => (v === "" || v === null ? undefined : v),
    z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Travel month must be YYYY-MM").optional(),
  ),
  budgetPerPerson: z.preprocess(
    (v) => (v === "" || v === null ? undefined : v),
    z.coerce.number().int().min(0, "Budget can't be negative").optional(),
  ),
  nextFollowUpDate: optionalDay,
  remarks: z.string().trim().min(1, "Remarks are required").max(2000),
});

export const EveningReportSubmitSchema = z.object({
  remarks: z.string().trim().min(1, "Today's lead remarks are required").max(4000),
});

/** ?date= on the report GETs — defaults to today (India time) when omitted. */
export const ReportDateQuerySchema = z.object({ date: optionalDay });

export const SalesDayReviewSchema = z.object({
  date: day,
  comments: z.string().trim().max(4000).optional().default(""),
});

export type LeadDailyUpdateInput = z.infer<typeof LeadDailyUpdateSchema>;
