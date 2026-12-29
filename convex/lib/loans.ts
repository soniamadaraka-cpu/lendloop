import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import { today } from "./dates";

type Range = { startDate: string; endDate: string };

/** A loan that is still out keeps its tool busy, even after its end date. */
export function busyUntil(loan: Range, now = today()): string {
  return loan.startDate <= now && loan.endDate < now ? now : loan.endDate;
}

export function overlaps(loan: Range, wanted: Range): boolean {
  return loan.startDate <= wanted.endDate && wanted.startDate <= busyUntil(loan);
}

export async function approvedLoans(ctx: QueryCtx | MutationCtx, toolId: Id<"tools">) {
  return await ctx.db
    .query("loans")
    .withIndex("by_tool", (q) => q.eq("toolId", toolId).eq("status", "approved"))
    .collect();
}

export async function isOnLoan(ctx: QueryCtx | MutationCtx, toolId: Id<"tools">) {
  const now = today();
  return (await approvedLoans(ctx, toolId)).some((loan) => loan.startDate <= now);
}

/**
 * Changes a loan's status and queues the matching notification in the same
 * transaction, so one can never happen without the other.
 */
export async function moveLoan(
  ctx: MutationCtx,
  loan: Doc<"loans">,
  status: "approved" | "declined" | "cancelled" | "returned",
) {
  await ctx.db.patch(loan._id, { status });
  const recipientId = status === "cancelled" ? loan.ownerId : loan.borrowerId;
  await queueNotification(ctx, loan._id, recipientId, status);
}

export async function queueNotification(
  ctx: MutationCtx,
  loanId: Id<"loans">,
  recipientId: Id<"users">,
  kind: "requested" | "approved" | "declined" | "cancelled" | "returned",
) {
  const notificationId = await ctx.db.insert("notifications", {
    dedupeKey: `${kind}:${loanId}`,
    loanId,
    recipientId,
    kind,
    status: "pending",
    attempts: 0,
    updatedAt: Date.now(),
  });
  await ctx.scheduler.runAfter(0, internal.automation.deliver, { notificationId });
}
