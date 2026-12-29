import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  type MutationCtx,
  type QueryCtx,
  internalAction,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import { today } from "./lib/dates";
import { TO_N8N, sign } from "./lib/tokens";

const MINUTE = 60 * 1000;
const RETRY_DELAYS = [30 * 1000, 2 * MINUTE, 10 * MINUTE, 60 * MINUTE];
/** After this long, a claim whose workflow died can be taken over. */
const CLAIM_EXPIRES = 10 * MINUTE;
const GIVE_UP_AFTER = 2 * 60 * MINUTE;

// --- Convex to n8n: tell a neighbor that a request changed -----------------

/** Everything n8n needs to write one message, and nothing more. */
export const message = internalQuery({
  args: { notificationId: v.id("notifications") },
  handler: async (ctx, { notificationId }) => {
    const notification = await ctx.db.get(notificationId);
    if (!notification || notification.status !== "pending") return null;
    const loan = await ctx.db.get(notification.loanId);
    const recipient = await ctx.db.get(notification.recipientId);
    const tool = loan && (await ctx.db.get(loan.toolId));
    if (!loan || !recipient || !tool) return null;
    return {
      key: notification.dedupeKey,
      kind: notification.kind,
      tool: tool.name,
      startDate: loan.startDate,
      endDate: loan.endDate,
      firstName: recipient.firstName,
      email: recipient.email,
    };
  },
});

export const deliver = internalAction({
  args: { notificationId: v.id("notifications") },
  handler: async (ctx, { notificationId }) => {
    const data = await ctx.runQuery(internal.automation.message, { notificationId });
    if (!data) return;
    let error: string | undefined;
    try {
      const url = process.env.N8N_WEBHOOK_URL;
      if (!url) throw new Error("N8N_WEBHOOK_URL is not set.");
      const token = await sign(process.env.N8N_WEBHOOK_SECRET, TO_N8N, "notify", data);
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
        signal: AbortSignal.timeout(15_000),
      });
      // n8n answers 200 even when a workflow crashes, so only our own 202 counts.
      if (response.status !== 202) error = `n8n answered ${response.status}.`;
    } catch (e) {
      error = e instanceof Error ? e.message : "Could not reach n8n.";
    }
    if (error) await ctx.runMutation(internal.automation.retryLater, { notificationId, error });
  },
});

export const retryLater = internalMutation({
  args: { notificationId: v.id("notifications"), error: v.string() },
  handler: async (ctx, { notificationId, error }) => {
    const notification = await ctx.db.get(notificationId);
    if (!notification || notification.status !== "pending") return;
    const delay = RETRY_DELAYS[notification.attempts];
    await ctx.db.patch(notificationId, {
      attempts: notification.attempts + 1,
      status: delay === undefined ? "failed" : "pending",
      error,
      updatedAt: Date.now(),
    });
    if (delay !== undefined) {
      await ctx.scheduler.runAfter(delay, internal.automation.deliver, { notificationId });
    }
  },
});

// --- n8n to Convex: called only by the signed endpoints in http.ts ---------

const overdueKey = (loanId: Id<"loans">, day: string) => `overdue:${loanId}:${day}`;

function byKey(ctx: QueryCtx | MutationCtx, key: string) {
  return ctx.db
    .query("notifications")
    .withIndex("by_key", (q) => q.eq("dedupeKey", key))
    .unique();
}

/** Can someone start sending this now? */
function canClaim(notification: Doc<"notifications">): boolean {
  if (notification.status === "sent") return false;
  if (notification.status !== "sending") return true;
  return Date.now() - notification.updatedAt > CLAIM_EXPIRES;
}

/** Overdue loans whose borrower has not been reminded today. */
export const overdue = internalQuery({
  args: {},
  handler: async (ctx) => {
    const day = today();
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_status_end", (q) => q.eq("status", "approved").lt("endDate", day))
      .take(500);
    const reminders = [];
    for (const loan of loans) {
      const key = overdueKey(loan._id, day);
      const existing = await byKey(ctx, key);
      if (existing && !canClaim(existing)) continue;
      const borrower = await ctx.db.get(loan.borrowerId);
      const tool = await ctx.db.get(loan.toolId);
      if (!borrower || !tool) continue;
      reminders.push({
        key,
        tool: tool.name,
        endDate: loan.endDate,
        firstName: borrower.firstName,
        email: borrower.email,
      });
    }
    return reminders;
  },
});

/**
 * n8n asks this right before sending. Mutations are serialized, so when a
 * retry and the original race, exactly one of them hears "proceed".
 */
export const claim = internalMutation({
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    const existing = await byKey(ctx, key);
    if (existing) {
      if (!canClaim(existing)) return { proceed: false };
      await ctx.db.patch(existing._id, { status: "sending", updatedAt: Date.now() });
      return { proceed: true };
    }

    // Only today's reminder may be created here, and only if it is still due.
    const [kind, rawId, day] = key.split(":");
    const loanId = ctx.db.normalizeId("loans", rawId ?? "");
    const loan = kind === "overdue" && day === today() && loanId ? await ctx.db.get(loanId) : null;
    if (!loan || loan.status !== "approved" || loan.endDate >= today()) return { proceed: false };
    await ctx.db.insert("notifications", {
      dedupeKey: key,
      loanId: loan._id,
      recipientId: loan.borrowerId,
      kind: "overdue",
      status: "sending",
      attempts: 1,
      updatedAt: Date.now(),
    });
    return { proceed: true };
  },
});

/** Safe to repeat: once something is sent, later reports change nothing. */
export const report = internalMutation({
  args: {
    key: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed")),
    error: v.optional(v.string()),
  },
  handler: async (ctx, { key, status, error }) => {
    const notification = await byKey(ctx, key);
    if (!notification) return { recorded: false };
    if (notification.status !== "sent") {
      await ctx.db.patch(notification._id, {
        status,
        error: status === "failed" ? (error ?? "Unknown error").slice(0, 300) : undefined,
        updatedAt: Date.now(),
      });
    }
    return { recorded: true };
  },
});

export const recordFailure = internalMutation({
  args: {
    executionId: v.string(),
    workflow: v.string(),
    node: v.string(),
    message: v.string(),
  },
  handler: async (ctx, failure) => {
    const existing = await ctx.db
      .query("workflowFailures")
      .withIndex("by_execution", (q) => q.eq("executionId", failure.executionId))
      .unique();
    if (!existing) {
      await ctx.db.insert("workflowFailures", {
        ...failure,
        message: failure.message.slice(0, 300),
      });
    }
    return { recorded: true };
  },
});

// --- Safety net ------------------------------------------------------------

/** Marks anything n8n accepted but never finished as failed, so an admin sees it. */
export const failStuck = internalMutation({
  args: {},
  handler: async (ctx) => {
    for (const status of ["pending", "sending"] as const) {
      const stuck = await ctx.db
        .query("notifications")
        .withIndex("by_status", (q) =>
          q.eq("status", status).lt("updatedAt", Date.now() - GIVE_UP_AFTER),
        )
        .take(200);
      for (const notification of stuck) {
        await ctx.db.patch(notification._id, {
          status: "failed",
          error: notification.error ?? "n8n never confirmed this message.",
          updatedAt: Date.now(),
        });
      }
    }
  },
});
