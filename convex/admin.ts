import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin } from "./lib/access";
import { today } from "./lib/dates";

export const loans = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const loans = await ctx.db.query("loans").order("desc").take(200);
    return await Promise.all(
      loans.map(async (loan) => {
        const [tool, owner, borrower] = await Promise.all([
          ctx.db.get(loan.toolId),
          ctx.db.get(loan.ownerId),
          ctx.db.get(loan.borrowerId),
        ]);
        return {
          _id: loan._id,
          tool: tool?.name ?? "Removed tool",
          lender: owner?.firstName ?? "Unknown",
          borrower: borrower?.firstName ?? "Unknown",
          startDate: loan.startDate,
          endDate: loan.endDate,
          status: loan.status,
          overdue: loan.status === "approved" && loan.endDate < today(),
        };
      }),
    );
  },
});

/** People with at least one listing. */
export const lenders = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_removed", (q) => q.eq("removed", false))
      .take(500);
    const counts = new Map<(typeof tools)[number]["ownerId"], number>();
    for (const tool of tools) counts.set(tool.ownerId, (counts.get(tool.ownerId) ?? 0) + 1);
    const people = await Promise.all(
      [...counts].map(async ([userId, listings]) => {
        const user = await ctx.db.get(userId);
        return user && {
          _id: user._id,
          firstName: user.firstName,
          email: user.email,
          trustedLender: user.trustedLender,
          listings,
        };
      }),
    );
    return people.filter((person) => person !== null);
  },
});

export const setTrustedLender = mutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  handler: async (ctx, { userId, trusted }) => {
    await requireAdmin(ctx);
    if (!(await ctx.db.get(userId))) throw new ConvexError("User not found.");
    await ctx.db.patch(userId, { trustedLender: trusted });
  },
});

/** Everything that went wrong in the automations, so failures are never silent. */
export const automationProblems = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const [notifications, workflows] = await Promise.all([
      ctx.db
        .query("notifications")
        .withIndex("by_status", (q) => q.eq("status", "failed"))
        .order("desc")
        .take(50),
      ctx.db.query("workflowFailures").order("desc").take(50),
    ]);
    return [
      ...notifications.map((n) => ({
        _id: n._id as string,
        title: `Notification "${n.kind}" not sent`,
        detail: n.error ?? "No details",
        at: n.updatedAt,
      })),
      ...workflows.map((f) => ({
        _id: f._id as string,
        title: `n8n: ${f.workflow}`,
        detail: `${f.node}: ${f.message}`,
        at: f._creationTime,
      })),
    ].sort((a, b) => b.at - a.at);
  },
});
