import type { Doc } from "@/convex/_generated/dataModel";

export type Category = Doc<"tools">["category"];
export type Condition = Doc<"tools">["condition"];
export type LoanStatus = Doc<"loans">["status"];
type Notification = Doc<"notifications">;

export const CATEGORIES: Record<Category, string> = {
  "power-tools": "Power tools",
  "hand-tools": "Hand tools",
  garden: "Garden",
  kitchen: "Kitchen",
  camping: "Camping",
  other: "Other",
};

export const CONDITIONS: Record<Condition, string> = {
  "like-new": "Like new",
  good: "Good",
  worn: "Worn but works",
};

export const STATUSES: Record<LoanStatus, string> = {
  requested: "Waiting for an answer",
  approved: "Approved",
  declined: "Declined",
  cancelled: "Cancelled",
  returned: "Returned",
};

const MESSAGES: Record<Notification["kind"], string> = {
  requested: "Request email",
  approved: "Approval email",
  declined: "Decline email",
  cancelled: "Cancellation email",
  returned: "Return email",
  overdue: "Reminder",
};

export function keysOf<T extends string>(labels: Record<T, string>): T[] {
  return Object.keys(labels) as T[];
}

export function activityText(item: Pick<Notification, "kind" | "status" | "updatedAt">): string {
  const message = MESSAGES[item.kind];
  if (item.status === "sent") return `${message} sent ${timeAgo(item.updatedAt)}`;
  if (item.status === "failed") return `${message} could not be sent`;
  return `${message} on its way`;
}

export function timeAgo(time: number): string {
  const minutes = Math.round((Date.now() - time) / 60_000);
  const format = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (minutes < 1) return "just now";
  if (minutes < 60) return format.format(-minutes, "minute");
  if (minutes < 60 * 24) return format.format(-Math.round(minutes / 60), "hour");
  return format.format(-Math.round(minutes / 60 / 24), "day");
}

export function dateRange(start: string, end: string): string {
  const format = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return start === end
    ? format.format(new Date(start))
    : format.formatRange(new Date(start), new Date(end));
}
