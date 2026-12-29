import { ConvexError, v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { findUser } from "./lib/access";

/** Creates or refreshes the caller's own record from their verified Clerk token. */
export const ensure = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new ConvexError("Please sign in first.");
    if (!identity.email) throw new ConvexError("Your account needs an email address.");

    const profile = {
      firstName: (identity.givenName ?? identity.name?.split(" ")[0] ?? "").trim() || "Neighbor",
      email: identity.email,
    };
    const existing = await findUser(ctx);
    if (!existing) {
      await ctx.db.insert("users", {
        tokenIdentifier: identity.tokenIdentifier,
        ...profile,
        role: "user",
        trustedLender: false,
      });
    } else if (existing.email !== profile.email || existing.firstName !== profile.firstName) {
      await ctx.db.patch(existing._id, profile);
    }
  },
});

export const me = query({
  args: {},
  handler: async (ctx) => {
    const user = await findUser(ctx);
    return user && { firstName: user.firstName, isAdmin: user.role === "admin" };
  },
});

/**
 * Internal, so no browser can reach it. Run it from the command line:
 * npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'
 */
export const setRole = internalMutation({
  args: { email: v.string(), role: v.union(v.literal("user"), v.literal("admin")) },
  handler: async (ctx, { email, role }) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (!user) throw new ConvexError("No user has that email. Sign in once first.");
    await ctx.db.patch(user._id, { role });
  },
});
