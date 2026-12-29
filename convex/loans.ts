import { ConvexError, v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { type QueryCtx, mutation, query } from "./_generated/server";
import { requireLoanAsBorrower, requireLoanAsOwner, requireUser } from "./lib/access";
import { addDays, daysBetween, isDate, today } from "./lib/dates";
import { approvedLoans, moveLoan, overlaps, queueNotification } from "./lib/loans";

const MAX_DAYS = 30;
const MAX_OPEN_REQUESTS = 10;
const PAGE = 100;

export const request = mutation({
  args: { toolId: v.id("tools"), startDate: v.string(), endDate: v.string() },
  handler: async (ctx, { toolId, startDate, endDate }) => {
    const user = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.removed) throw new ConvexError("That tool is no longer listed.");
    if (tool.ownerId === user._id) throw new ConvexError("That's your own tool.");

    if (!isDate(startDate) || !isDate(endDate)) throw new ConvexError("Pick valid dates.");
    // One day of slack, because "today" is still yesterday west of UTC.
    if (startDate < addDays(today(), -1)) throw new ConvexError("The start date has passed.");
    if (endDate < startDate) throw new ConvexError("The end date is before the start date.");
    if (daysBetween(startDate, endDate) >= MAX_DAYS) {
      throw new ConvexError(`Loans can last up to ${MAX_DAYS} days.`);
    }

    const booked = await approvedLoans(ctx, toolId);
    if (booked.some((loan) => overlaps(loan, { startDate, endDate }))) {
      throw new ConvexError("Someone already has it for those dates.");
    }

    const open = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", user._id).eq("status", "requested"))
      .take(MAX_OPEN_REQUESTS);
    if (open.some((loan) => loan.toolId === toolId)) {
      throw new ConvexError("You already have an open request for this tool.");
    }
    if (open.length === MAX_OPEN_REQUESTS) {
      throw new ConvexError("You have too many open requests. Wait for a reply or cancel one.");
    }

    const loanId = await ctx.db.insert("loans", {
      toolId,
      ownerId: tool.ownerId,
      borrowerId: user._id,
      startDate,
      endDate,
      status: "requested",
    });
    await queueNotification(ctx, loanId, tool.ownerId, "requested");
    return loanId;
  },
});

export const approve = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const loan = await requireLoanAsOwner(ctx, loanId);
    if (loan.status !== "requested") throw new ConvexError("This request was already answered.");
    if (loan.endDate < today()) throw new ConvexError("Those dates have passed.");
    if ((await approvedLoans(ctx, loan.toolId)).some((other) => overlaps(other, loan))) {
      throw new ConvexError("You already approved someone else for those dates.");
    }
    await moveLoan(ctx, loan, "approved");

    // Tell anyone who wanted the same dates now, not after a failed approval.
    const rivals = await ctx.db
      .query("loans")
      .withIndex("by_tool", (q) => q.eq("toolId", loan.toolId).eq("status", "requested"))
      .collect();
    for (const rival of rivals) {
      if (overlaps(loan, rival)) await moveLoan(ctx, rival, "declined");
    }
  },
});

export const decline = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const loan = await requireLoanAsOwner(ctx, loanId);
    if (loan.status !== "requested") throw new ConvexError("This request was already answered.");
    await moveLoan(ctx, loan, "declined");
  },
});

export const cancel = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const loan = await requireLoanAsBorrower(ctx, loanId);
    if (loan.status !== "requested") throw new ConvexError("This request was already answered.");
    await moveLoan(ctx, loan, "cancelled");
  },
});

/** Only the lender can confirm a return, since they are the one holding the tool again. */
export const markReturned = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const loan = await requireLoanAsOwner(ctx, loanId);
    if (loan.status !== "approved") throw new ConvexError("This tool isn't out on loan.");
    await moveLoan(ctx, loan, "returned");
  },
});

async function describe(ctx: QueryCtx, loan: Doc<"loans">, viewer: "owner" | "borrower") {
  const [tool, other, activity] = await Promise.all([
    ctx.db.get(loan.toolId),
    ctx.db.get(viewer === "owner" ? loan.borrowerId : loan.ownerId),
    ctx.db
      .query("notifications")
      .withIndex("by_loan", (q) => q.eq("loanId", loan._id))
      .order("desc")
      .take(3),
  ]);
  return {
    _id: loan._id,
    tool: tool?.name ?? "Removed tool",
    startDate: loan.startDate,
    endDate: loan.endDate,
    status: loan.status,
    overdue: loan.status === "approved" && loan.endDate < today(),
    otherPerson: other?.firstName ?? "Neighbor",
    // Shared only while both people need to arrange a handover.
    otherEmail: loan.status === "approved" ? other?.email : undefined,
    activity: activity.map(({ _id, kind, status, updatedAt }) => ({
      _id,
      kind,
      status,
      updatedAt,
    })),
  };
}

export const myRequests = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", user._id))
      .take(1000);
    const newest = loans.sort((a, b) => b._creationTime - a._creationTime).slice(0, PAGE);
    return await Promise.all(newest.map((loan) => describe(ctx, loan, "borrower")));
  },
});

export const incoming = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .order("desc")
      .take(PAGE);
    return await Promise.all(loans.map((loan) => describe(ctx, loan, "owner")));
  },
});
