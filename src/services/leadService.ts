import { prisma } from "@/lib/prisma";
import type { Paginated } from "@/types/admin";
import type { Prisma, LeadStatus } from "@/generated/prisma/client";
import { createBookingFromWonLead } from "@/services/bookingService";
import { trackingCode, parseTrackingCode } from "@/lib/idCodes";
import { autoAssignLead } from "@/services/leadAssignmentService";
import { ApiError } from "@/lib/apiError";
import type { Viewer } from "@/lib/permissions";
import { normalizeMobile } from "@/lib/phone";

export interface ListQuery {
  search?: string;
  page?: number;
  pageSize?: number;
  filter?: Prisma.LeadWhereInput;
}

/** Admin sees every Lead; everyone else only the ones assigned to them (Lead.assignedToId, written by leadAssignmentService.assignLead / auto-assign). */
export function leadVisibilityScope(viewer: Viewer): Prisma.LeadWhereInput {
  return viewer.isAdmin ? {} : { assignedToId: viewer.id };
}

/** Existence + ownership probe — throws 404 (never 403) whether the Lead doesn't exist or simply isn't visible to this viewer, so a normal user can't distinguish "not found" from "not yours." Callers still use the existing getLead/updateLead/etc. for the actual read/write after this passes. */
export async function requireLeadAccess(id: string, viewer: Viewer) {
  const lead = await prisma.lead.findFirst({ where: { id, isDeleted: false, ...leadVisibilityScope(viewer) } });
  if (!lead) throw new ApiError(404, "Lead not found");
  return lead;
}

export async function listLeads(query: ListQuery = {}, viewer: Viewer): Promise<Paginated<Prisma.LeadGetPayload<{
  include: { destination: true; assignedTo: true };
}>>> {
  const { search = "", page = 1, pageSize = 10, filter = {} } = query;

  const where: Prisma.LeadWhereInput = { isDeleted: false, ...leadVisibilityScope(viewer), ...filter };

  if (search.trim()) {
    const or: Prisma.LeadWhereInput[] = [
      { customerName: { contains: search, mode: "insensitive" } },
      { mobile: { contains: search, mode: "insensitive" } },
      { email: { contains: search, mode: "insensitive" } },
    ];
    // The shared 6-digit tracking code is this Lead's own seq — every Quotation/Booking tied
    // to it displays the same number, so this one match also surfaces the whole journey.
    const seq = parseTrackingCode(search);
    if (seq !== null) or.push({ seq });
    where.OR = or;
  }

  const total = await prisma.lead.count({ where });
  const items = await prisma.lead.findMany({
    where,
    include: { destination: true, assignedTo: true },
    orderBy: { createdDate: "desc" },
    skip: (page - 1) * pageSize,
    take: pageSize,
  });

  return { items, total, page, pageSize };
}

export async function getLead(id: string) {
  return prisma.lead.findUnique({
    where: { id },
    include: {
      destination: true,
      assignedTo: true,
      activities: { orderBy: { createdDate: "desc" } },
    },
  });
}

/** Creates a Lead. If no assignee was given (the common case — the public enquiry form and a blank "Assign to" on the admin form both omit it), auto-assigns it via round robin against today's Roster so it never sits unclaimed. */
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** The India-time calendar day (yyyy-mm-dd) an instant falls on. */
const istDay = (d: Date) => new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

/**
 * Turns the "Lead Creation Date" a user picked (a yyyy-mm-dd day) into the lead's createdDate timestamp:
 * that day at the current India time of day, so leads entered the same day keep their natural order.
 * Returns undefined when nothing should change — no day picked, or (on edit) the same day the lead
 * already has, so re-saving a lead never shifts its original timestamp. Future days are rejected.
 */
export function resolveLeadCreatedDate(day: string | undefined, existing?: Date): Date | undefined {
  if (!day) return undefined;
  if (existing && istDay(existing) === day) return undefined;
  const now = new Date();
  if (day > istDay(now)) throw new ApiError(400, "Lead creation date can't be in the future");
  const timeOfDay = (now.getTime() + IST_OFFSET_MS) % DAY_MS;
  const stamped = new Date(Date.parse(`${day}T00:00:00Z`) - IST_OFFSET_MS + timeOfDay);
  return stamped > now ? now : stamped;
}

/** Leads list column filters → a Prisma where-fragment. Date ranges are inclusive calendar days:
 * Created is a real timestamp, so its days are India-time days; Travel Date is stored as a bare
 * calendar day (UTC midnight), so it's compared as such. */
export function leadColumnFilter(f: {
  destinationId?: string;
  leadType?: Prisma.LeadWhereInput["leadType"];
  createdFrom?: string;
  createdTo?: string;
  travelFrom?: string;
  travelTo?: string;
}): Prisma.LeadWhereInput {
  const where: Prisma.LeadWhereInput = {};
  const utcMidnight = (day: string) => Date.parse(`${day}T00:00:00Z`);
  if (f.destinationId) where.destinationId = f.destinationId;
  if (f.leadType) where.leadType = f.leadType;
  if (f.createdFrom || f.createdTo) {
    where.createdDate = {
      ...(f.createdFrom && { gte: new Date(utcMidnight(f.createdFrom) - IST_OFFSET_MS) }),
      ...(f.createdTo && { lt: new Date(utcMidnight(f.createdTo) - IST_OFFSET_MS + DAY_MS) }),
    };
  }
  if (f.travelFrom || f.travelTo) {
    where.travelDate = {
      ...(f.travelFrom && { gte: new Date(utcMidnight(f.travelFrom)) }),
      ...(f.travelTo && { lt: new Date(utcMidnight(f.travelTo) + DAY_MS) }),
    };
  }
  return where;
}

export async function createLead(payload: Prisma.LeadUncheckedCreateInput) {
  const created = await prisma.lead.create({
    data: { ...payload, mobileNormalized: normalizeMobile(payload.mobile) },
  });
  if (!created.assignedToId) {
    try {
      const assigned = await autoAssignLead(created.id);
      if (assigned) return assigned;
    } catch (err) {
      console.error("[leadService.createLead] Auto-assign failed", err);
    }
  }
  return created;
}

export async function updateLead(id: string, payload: Prisma.LeadUncheckedUpdateInput) {
  const data = typeof payload.mobile === "string" ? { ...payload, mobileNormalized: normalizeMobile(payload.mobile) } : payload;
  return prisma.lead.update({ where: { id }, data });
}

export async function removeLead(id: string) {
  return prisma.lead.update({ where: { id }, data: { isDeleted: true } });
}

export async function updateLeadStatus(id: string, status: LeadStatus) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.lead.findUniqueOrThrow({ where: { id } });
    const updated = await tx.lead.update({ where: { id }, data: { status } });
    await tx.leadActivity.create({
      data: {
        leadId: id,
        message: `Status changed from ${current.status} to ${status}`,
      },
    });

    // Most bookings arrive automatically via this trigger — manual Add Booking is for exceptions.
    if (status === "Won" && current.status !== "Won") {
      await createBookingFromWonLead(tx, {
        id: updated.id,
        destinationId: updated.destinationId,
        travelDate: updated.travelDate,
      });
      await tx.leadActivity.create({
        data: {
          leadId: id,
          message: `Booking ${trackingCode(updated.seq)} created automatically`,
        },
      });
    }

    return updated;
  });
}
