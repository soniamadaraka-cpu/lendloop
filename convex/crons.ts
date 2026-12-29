import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
crons.interval("flag stuck notifications", { hours: 1 }, internal.automation.failStuck);
export default crons;
