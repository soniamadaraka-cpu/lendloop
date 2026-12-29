import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const category = v.union(
  v.literal("power-tools"),
  v.literal("hand-tools"),
  v.literal("garden"),
  v.literal("kitchen"),
  v.literal("camping"),
  v.literal("other"),
);

export const condition = v.union(v.literal("like-new"), v.literal("good"), v.literal("worn"));

export const loanStatus = v.union(
  v.literal("requested"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("cancelled"),
  v.literal("returned"),
);

export const notificationKind = v.union(
  v.literal("requested"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("cancelled"),
  v.literal("returned"),
  v.literal("overdue"),
);

export default defineSchema({
  users: defineTable({
    tokenIdentifier: v.string(),
    firstName: v.string(),
    email: v.string(),
    // Only ever changed by internal functions. See users.setRole.
    role: v.union(v.literal("user"), v.literal("admin")),
    trustedLender: v.boolean(),
  })
    .index("by_token", ["tokenIdentifier"])
    .index("by_email", ["email"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category,
    condition,
    description: v.string(),
    // Removed listings are kept so that past loans still make sense.
    removed: v.boolean(),
  })
    .index("by_removed", ["removed"])
    .index("by_removed_category", ["removed", "category"])
    .index("by_owner", ["ownerId", "removed"]),

  loans: defineTable({
    toolId: v.id("tools"),
    ownerId: v.id("users"),
    borrowerId: v.id("users"),
    startDate: v.string(), // YYYY-MM-DD, UTC
    endDate: v.string(),
    status: loanStatus,
  })
    .index("by_tool", ["toolId", "status"])
    .index("by_owner", ["ownerId"])
    .index("by_borrower", ["borrowerId", "status"])
    .index("by_status_end", ["status", "endDate"]),

  // One row per message we owe someone. dedupeKey is what makes retries safe.
  notifications: defineTable({
    dedupeKey: v.string(),
    loanId: v.id("loans"),
    recipientId: v.id("users"),
    kind: notificationKind,
    status: v.union(
      v.literal("pending"),
      v.literal("sending"),
      v.literal("sent"),
      v.literal("failed"),
    ),
    attempts: v.number(),
    updatedAt: v.number(),
    error: v.optional(v.string()),
  })
    .index("by_key", ["dedupeKey"])
    .index("by_loan", ["loanId"])
    .index("by_status", ["status", "updatedAt"]),

  // Written by the n8n error workflow.
  workflowFailures: defineTable({
    executionId: v.string(),
    workflow: v.string(),
    node: v.string(),
    message: v.string(),
  }).index("by_execution", ["executionId"]),
});
