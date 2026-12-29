import { ConvexError } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

type Ctx = QueryCtx | MutationCtx;

export async function findUser(ctx: Ctx): Promise<Doc<"users"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  return await ctx.db
    .query("users")
    .withIndex("by_token", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
    .unique();
}

export async function requireUser(ctx: Ctx): Promise<Doc<"users">> {
  const user = await findUser(ctx);
  if (!user) throw new ConvexError("Please sign in first.");
  return user;
}

export async function requireAdmin(ctx: Ctx): Promise<Doc<"users">> {
  const user = await requireUser(ctx);
  if (user.role !== "admin") throw new ConvexError("Only admins can do that.");
  return user;
}

/** Loads a loan only for its lender. Everyone else gets the same "not found". */
export async function requireLoanAsOwner(ctx: Ctx, loanId: Id<"loans">) {
  const user = await requireUser(ctx);
  const loan = await ctx.db.get(loanId);
  if (!loan || loan.ownerId !== user._id) throw new ConvexError("Request not found.");
  return loan;
}

export async function requireLoanAsBorrower(ctx: Ctx, loanId: Id<"loans">) {
  const user = await requireUser(ctx);
  const loan = await ctx.db.get(loanId);
  if (!loan || loan.borrowerId !== user._id) throw new ConvexError("Request not found.");
  return loan;
}
