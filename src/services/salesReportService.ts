import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/apiError";
import { trackingCode } from "@/lib/idCodes";
import type { LeadDailyUpdateInput } from "@/lib/validation/salesReport";
import type { LeadCallStatus, LeadQuality } from "@/generated/prisma/client";

/**
 * Daily Lead Update → Evening Report → TL Review → Marketing Review.
 * Every count on those screens is computed live from LeadDailyUpdate rows, so the reports always
 * match what's in the CRM; only the free-text parts (evening remarks, TL comments) are stored separately.
 */

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MARKETING_DAYS = 7;

/** Today's India-time calendar day, yyyy-mm-dd. */
export function istToday(): string {
  return new Date(Date.now() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** A yyyy-mm-dd day as the value stored in a `@db.Date` column. */
const dbDate = (day: string) => new Date(`${day}T00:00:00Z`);
const dayKey = (d: Date) => d.toISOString().slice(0, 10);

function assertNotFuture(day: string) {
  if (day > istToday()) throw new ApiError(400, "Date can't be in the future");
}

const CALL_STATUS_LABEL: Record<LeadCallStatus, string> = {
  Quoted: "Quoted",
  FollowUp: "Follow-up",
  NotReachable: "Not reachable",
  Converted: "Converted",
  NotInterested: "Not interested",
};

/** Report grouping: every domestic destination rolls up into one "Domestic" row, international ones stay by name. */
const destinationGroup = (d: { name: string; isDomestic: boolean }) => (d.isDomestic ? "Domestic" : d.name);

const fullName = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`.trim();

interface Counts {
  attended: number;
  hot: number;
  warm: number;
  cold: number;
  quotationSent: number;
}

const emptyCounts = (): Counts => ({ attended: 0, hot: 0, warm: 0, cold: 0, quotationSent: 0 });

function addTo(c: Counts, u: { quality: LeadQuality; quotationSent: boolean }) {
  c.attended += 1;
  if (u.quality === "Hot") c.hot += 1;
  else if (u.quality === "Warm") c.warm += 1;
  else c.cold += 1;
  if (u.quotationSent) c.quotationSent += 1;
}

function tally(updates: { quality: LeadQuality; quotationSent: boolean }[]): Counts {
  const c = emptyCounts();
  for (const u of updates) addTo(c, u);
  return c;
}

/** Per-destination-group rows, busiest first. */
function byGroup(updates: { quality: LeadQuality; quotationSent: boolean; lead: { destination: { name: string; isDomestic: boolean } } }[]) {
  const groups = new Map<string, Counts>();
  for (const u of updates) {
    const g = destinationGroup(u.lead.destination);
    if (!groups.has(g)) groups.set(g, emptyCounts());
    addTo(groups.get(g)!, u);
  }
  return [...groups.entries()]
    .map(([group, c]) => ({ group, ...c }))
    .sort((a, b) => b.attended - a.attended || a.group.localeCompare(b.group));
}

const UPDATE_WITH_GROUP = {
  quality: true,
  quotationSent: true,
  lead: { select: { destination: { select: { name: true, isDomestic: true } } } },
} as const;

/* ------------------------------------------------------------------ */
/*  1. My Leads Today                                                  */
/* ------------------------------------------------------------------ */

/**
 * The salesperson's working list for today: their open leads (not Won/Lost) plus anything they've
 * already updated today (even if it has since been closed or reassigned), each with today's update.
 * Always the caller's own leads — Admin included — since this is a personal worklist.
 */
export async function getMyLeadsToday(userId: string) {
  const date = istToday();
  const leads = await prisma.lead.findMany({
    where: {
      isDeleted: false,
      OR: [
        { assignedToId: userId, status: { notIn: ["Won", "Lost"] } },
        { dailyUpdates: { some: { userId, date: dbDate(date) } } },
      ],
    },
    select: {
      id: true,
      seq: true,
      customerName: true,
      mobile: true,
      source: true,
      status: true,
      travelDate: true,
      destination: { select: { name: true, isDomestic: true } },
      dailyUpdates: { where: { userId, date: dbDate(date) }, take: 1 },
    },
    orderBy: { createdDate: "desc" },
  });

  return {
    date,
    leads: leads.map((l) => {
      const u = l.dailyUpdates[0];
      return {
        id: l.id,
        code: trackingCode(l.seq),
        customerName: l.customerName,
        mobile: l.mobile,
        source: l.source,
        status: l.status,
        destinationName: l.destination.name,
        group: destinationGroup(l.destination),
        travelDate: l.travelDate?.toISOString() ?? null,
        update: u
          ? {
              callStatus: u.callStatus,
              quality: u.quality,
              quotationSent: u.quotationSent,
              travelMonth: u.travelMonth,
              budgetPerPerson: u.budgetPerPerson,
              nextFollowUpDate: u.nextFollowUpDate ? dayKey(u.nextFollowUpDate) : null,
              remarks: u.remarks,
              updatedDate: u.updatedDate.toISOString(),
            }
          : null,
      };
    }),
  };
}

/**
 * Saves (or overwrites) today's update for one lead. Also sets the lead's Hot/Warm/Cold label to the
 * chosen quality and logs the update on the lead's timeline. Deliberately leaves Lead.status alone —
 * moving a lead to Won auto-creates a Booking, which must stay an explicit action on the lead itself.
 */
export async function saveLeadDailyUpdate(leadId: string, userId: string, input: LeadDailyUpdateInput) {
  const date = istToday();
  const data = {
    callStatus: input.callStatus,
    quality: input.quality,
    quotationSent: input.quotationSent,
    travelMonth: input.travelMonth ?? null,
    budgetPerPerson: input.budgetPerPerson ?? null,
    nextFollowUpDate: input.nextFollowUpDate ? dbDate(input.nextFollowUpDate) : null,
    remarks: input.remarks,
  };

  return prisma.$transaction(async (tx) => {
    const saved = await tx.leadDailyUpdate.upsert({
      where: { leadId_userId_date: { leadId, userId, date: dbDate(date) } },
      update: data,
      create: { leadId, userId, date: dbDate(date), ...data },
    });
    await tx.lead.update({ where: { id: leadId }, data: { leadType: input.quality } });
    const parts = [CALL_STATUS_LABEL[input.callStatus], input.quality];
    if (input.quotationSent) parts.push("Quotation sent");
    await tx.leadActivity.create({
      data: { leadId, message: `Daily update: ${parts.join(" · ")} — ${input.remarks}` },
    });
    return saved;
  });
}

/* ------------------------------------------------------------------ */
/*  2. Evening Report                                                  */
/* ------------------------------------------------------------------ */

export async function getEveningReport(userId: string, date = istToday()) {
  assertNotFuture(date);
  const [user, updates, report] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { firstName: true, lastName: true } }),
    prisma.leadDailyUpdate.findMany({ where: { userId, date: dbDate(date) }, select: UPDATE_WITH_GROUP }),
    prisma.salesDailyReport.findUnique({ where: { userId_date: { userId, date: dbDate(date) } } }),
  ]);
  return {
    date,
    userName: fullName(user),
    totals: tally(updates),
    byGroup: byGroup(updates),
    report: report ? { remarks: report.remarks, submittedAt: report.submittedAt.toISOString() } : null,
  };
}

/** Submits today's evening report. Re-submitting the same day replaces the remarks. */
export async function submitEveningReport(userId: string, remarks: string) {
  const date = istToday();
  const now = new Date();
  await prisma.salesDailyReport.upsert({
    where: { userId_date: { userId, date: dbDate(date) } },
    update: { remarks, submittedAt: now },
    create: { userId, date: dbDate(date), remarks, submittedAt: now },
  });
  return getEveningReport(userId, date);
}

/* ------------------------------------------------------------------ */
/*  3. TL Review                                                       */
/* ------------------------------------------------------------------ */

/**
 * One row per salesperson for the day: every active Sales-role user (so someone who updated nothing
 * still shows up with zeros), plus anyone else who updated leads or submitted a report that day.
 */
export async function getTeamReview(date = istToday()) {
  assertNotFuture(date);
  const [updates, reports, review, salesUsers] = await Promise.all([
    prisma.leadDailyUpdate.findMany({ where: { date: dbDate(date) }, select: { userId: true, quality: true, quotationSent: true } }),
    prisma.salesDailyReport.findMany({ where: { date: dbDate(date) } }),
    prisma.salesDayReview.findUnique({ where: { date: dbDate(date) } }),
    prisma.user.findMany({ where: { isActive: true, role: { name: "Sales" } }, select: { id: true } }),
  ]);

  const userIds = new Set([...salesUsers.map((u) => u.id), ...updates.map((u) => u.userId), ...reports.map((r) => r.userId)]);
  const users = await prisma.user.findMany({ where: { id: { in: [...userIds] } }, select: { id: true, firstName: true, lastName: true } });
  const reportByUser = new Map(reports.map((r) => [r.userId, r]));

  const rows = users
    .map((u) => {
      const report = reportByUser.get(u.id);
      return {
        userId: u.id,
        name: fullName(u),
        ...tally(updates.filter((x) => x.userId === u.id)),
        remarks: report?.remarks ?? null,
        submittedAt: report?.submittedAt.toISOString() ?? null,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    date,
    rows,
    totals: tally(updates),
    review: review ? { comments: review.comments, reviewedBy: review.reviewedBy, reviewedAt: review.reviewedAt.toISOString() } : null,
  };
}

/** Marks a day's team report as reviewed. Re-marking replaces the comments and reviewer. */
export async function markDayReviewed(date: string, comments: string, reviewedBy: string) {
  assertNotFuture(date);
  const now = new Date();
  await prisma.salesDayReview.upsert({
    where: { date: dbDate(date) },
    update: { comments, reviewedBy, reviewedAt: now },
    create: { date: dbDate(date), comments, reviewedBy, reviewedAt: now },
  });
  return getTeamReview(date);
}

/* ------------------------------------------------------------------ */
/*  4. Marketing Review                                                */
/* ------------------------------------------------------------------ */

/** The 7 days ending on `date` (newest first), plus that day split by destination group. */
export async function getMarketingReview(date = istToday()) {
  assertNotFuture(date);
  const end = dbDate(date);
  const start = new Date(end.getTime() - (MARKETING_DAYS - 1) * DAY_MS);

  const [rangeUpdates, dayUpdates] = await Promise.all([
    prisma.leadDailyUpdate.findMany({ where: { date: { gte: start, lte: end } }, select: { date: true, quality: true, quotationSent: true } }),
    prisma.leadDailyUpdate.findMany({ where: { date: end }, select: UPDATE_WITH_GROUP }),
  ]);

  const days = Array.from({ length: MARKETING_DAYS }, (_, i) => {
    const key = dayKey(new Date(end.getTime() - i * DAY_MS));
    return { date: key, ...tally(rangeUpdates.filter((u) => dayKey(u.date) === key)) };
  });

  return { date, days, byGroup: byGroup(dayUpdates), totals: tally(dayUpdates) };
}
