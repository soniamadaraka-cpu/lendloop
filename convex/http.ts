import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { type ActionCtx, httpAction } from "./_generated/server";
import { TO_CONVEX, verify } from "./lib/tokens";

const http = httpRouter();

/**
 * Registers an endpoint that only answers correctly signed calls from n8n.
 * The token's purpose must equal the path it was sent to.
 */
function signedRoute(
  method: "GET" | "POST",
  path: string,
  handle: (ctx: ActionCtx, data: Record<string, unknown>) => Promise<unknown>,
) {
  http.route({
    method,
    path,
    handler: httpAction(async (ctx, request) => {
      const token = request.headers.get("Authorization")?.replace(/^Bearer /, "") ?? "";
      const data = await verify(process.env.AUTOMATION_API_SECRET, TO_CONVEX, path, token);
      if (!data) return Response.json({ error: "Unauthorized" }, { status: 401 });
      try {
        return Response.json(await handle(ctx, data));
      } catch (e) {
        if (e instanceof BadRequest) return Response.json({ error: e.message }, { status: 400 });
        throw e;
      }
    }),
  });
}

class BadRequest extends Error {}

function text(data: Record<string, unknown>, field: string): string {
  const value = data[field];
  if (typeof value !== "string" || !value) throw new BadRequest(`"${field}" must be text.`);
  return value;
}

signedRoute("GET", "/automation/overdue", async (ctx) => {
  return { reminders: await ctx.runQuery(internal.automation.overdue, {}) };
});

signedRoute("POST", "/automation/claim", async (ctx, data) => {
  return await ctx.runMutation(internal.automation.claim, { key: text(data, "key") });
});

signedRoute("POST", "/automation/report", async (ctx, data) => {
  const status = text(data, "status");
  if (status !== "sent" && status !== "failed") throw new BadRequest("Unknown status.");
  return await ctx.runMutation(internal.automation.report, {
    key: text(data, "key"),
    status,
    error: typeof data.error === "string" ? data.error : undefined,
  });
});

signedRoute("POST", "/automation/failure", async (ctx, data) => {
  return await ctx.runMutation(internal.automation.recordFailure, {
    executionId: text(data, "executionId"),
    workflow: text(data, "workflow"),
    node: text(data, "node"),
    message: text(data, "message"),
  });
});

export default http;
