import { ConvexError, v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { type QueryCtx, mutation, query } from "./_generated/server";
import { requireUser } from "./lib/access";
import { isOnLoan, moveLoan } from "./lib/loans";
import { category, condition } from "./schema";

const PAGE = 200;

const details = {
  name: v.string(),
  category,
  condition,
  description: v.string(),
};

function clean<T extends { name: string; description: string }>(input: T): T {
  const name = input.name.trim();
  const description = input.description.trim();
  if (name.length < 2 || name.length > 60) {
    throw new ConvexError("The name needs 2 to 60 characters.");
  }
  if (description.length > 300) {
    throw new ConvexError("Keep the description under 300 characters.");
  }
  return { ...input, name, description };
}

async function listed(ctx: QueryCtx, wanted?: Doc<"tools">["category"]) {
  const tools = wanted
    ? ctx.db
        .query("tools")
        .withIndex("by_removed_category", (q) => q.eq("removed", false).eq("category", wanted))
    : ctx.db.query("tools").withIndex("by_removed", (q) => q.eq("removed", false));
  return await tools.order("desc").take(PAGE);
}

/** The only query that works signed out. It returns names and categories, nothing else. */
export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const tools = await listed(ctx);
    const busy = await Promise.all(tools.map((tool) => isOnLoan(ctx, tool._id)));
    return tools
      .filter((_, i) => !busy[i])
      .map((tool) => ({ name: tool.name, category: tool.category }));
  },
});

export const list = query({
  args: { category: v.optional(category) },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const tools = await listed(ctx, args.category);
    return await Promise.all(
      tools.map(async (tool) => {
        const owner = await ctx.db.get(tool.ownerId);
        return {
          _id: tool._id,
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          description: tool.description,
          available: !(await isOnLoan(ctx, tool._id)),
          isMine: tool.ownerId === user._id,
          lender: owner?.firstName ?? "Neighbor",
          trustedLender: owner?.trustedLender ?? false,
        };
      }),
    );
  },
});

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id).eq("removed", false))
      .order("desc")
      .take(PAGE);
    return await Promise.all(
      tools.map(async ({ _id, name, category, condition, description }) => ({
        _id,
        name,
        category,
        condition,
        description,
        available: !(await isOnLoan(ctx, _id)),
      })),
    );
  },
});

export const create = mutation({
  args: details,
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    return await ctx.db.insert("tools", { ...clean(args), ownerId: user._id, removed: false });
  },
});

export const update = mutation({
  args: { toolId: v.id("tools"), ...details },
  handler: async (ctx, { toolId, ...input }) => {
    const user = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.removed || tool.ownerId !== user._id) {
      throw new ConvexError("Listing not found.");
    }
    await ctx.db.patch(toolId, clean(input));
  },
});

/** Owners remove their own listings. Admins can remove any. */
export const remove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    const user = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    const allowed = tool && !tool.removed && (tool.ownerId === user._id || user.role === "admin");
    if (!allowed) throw new ConvexError("Listing not found.");

    await ctx.db.patch(toolId, { removed: true });

    // Open requests can't go ahead. Approved loans carry on until returned.
    const open = await ctx.db
      .query("loans")
      .withIndex("by_tool", (q) => q.eq("toolId", toolId).eq("status", "requested"))
      .collect();
    for (const loan of open) await moveLoan(ctx, loan, "declined");
  },
});
