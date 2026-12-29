import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { TO_CONVEX, TO_N8N, sign, verify } from "../convex/lib/tokens";
import schema from "../convex/schema";

const modules = import.meta.glob("../convex/**/*.*s");
const OUT = "out-secret-out-secret-out-secret-1";
const IN = "in-secret-in-secret-in-secret-12345";
const webhook = vi.fn();

async function setup() {
  const t = convexTest(schema, modules);
  const person = async (name: string) => {
    const as = t.withIdentity({ subject: name, name, email: `${name}@example.com` });
    await as.mutation(api.users.ensure, {});
    return as;
  };
  const [ann, ben, cat, ada] = await Promise.all(["ann", "ben", "cat", "ada"].map(person));
  await t.mutation(internal.users.setRole, { email: "ada@example.com", role: "admin" });
  const drill = {
    name: "Drill",
    category: "power-tools",
    condition: "good",
    description: "Two batteries",
  } as const;
  const toolId = await ann.mutation(api.tools.create, drill);
  return { t, ann, ben, cat, ada, drill, toolId };
}
type World = Awaited<ReturnType<typeof setup>>;

const week = { startDate: "2027-03-10", endDate: "2027-03-14" };

async function approvedLoan({ ann, ben, toolId }: World) {
  const loanId = await ben.mutation(api.loans.request, { toolId, ...week });
  await ann.mutation(api.loans.approve, { loanId });
  return loanId;
}

async function call(t: World["t"], method: string, path: string, data = {}, opts: { secret?: string; purpose?: string; audience?: string } = {}) {
  const token = await sign(opts.secret ?? IN, opts.audience ?? TO_CONVEX, opts.purpose ?? path, data);
  const res = await t.fetch(path, { method, headers: { Authorization: `Bearer ${token}` } });
  return { status: res.status, body: await res.json() };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2027-03-10T09:00:00Z"));
  vi.stubEnv("N8N_WEBHOOK_URL", "https://n8n.test/webhook");
  vi.stubEnv("N8N_WEBHOOK_SECRET", OUT);
  vi.stubEnv("AUTOMATION_API_SECRET", IN);
  webhook.mockReset().mockImplementation(async () => new Response("{}", { status: 202 }));
  vi.stubGlobal("fetch", webhook);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("access control", () => {
  test("signed-out visitors see only names and categories", async () => {
    const { t, toolId, drill } = await setup();
    expect(await t.query(api.tools.listPublic, {})).toEqual([
      { name: "Drill", category: "power-tools" },
    ]);
    await expect(t.query(api.tools.list, {})).rejects.toThrow("sign in");
    await expect(t.query(api.loans.incoming, {})).rejects.toThrow("sign in");
    await expect(t.mutation(api.tools.create, drill)).rejects.toThrow("sign in");
    await expect(t.mutation(api.loans.request, { toolId, ...week })).rejects.toThrow("sign in");
  });

  test("only the owner can edit; only the owner or an admin can remove", async () => {
    const { ann, ben, ada, drill, toolId } = await setup();
    await expect(ben.mutation(api.tools.update, { toolId, ...drill })).rejects.toThrow("not found");
    await expect(ada.mutation(api.tools.update, { toolId, ...drill })).rejects.toThrow("not found");
    await expect(ben.mutation(api.tools.remove, { toolId })).rejects.toThrow("not found");
    await ann.mutation(api.tools.update, { toolId, ...drill, name: "Big drill" });
    await ada.mutation(api.tools.remove, { toolId });
    expect(await ann.query(api.tools.mine, {})).toEqual([]);
  });

  test("only the lender answers a request, and only its borrower cancels it", async () => {
    const { ann, ben, cat, ada, toolId } = await setup();
    const loanId = await ben.mutation(api.loans.request, { toolId, ...week });
    for (const stranger of [ben, cat, ada]) {
      await expect(stranger.mutation(api.loans.approve, { loanId })).rejects.toThrow("not found");
      await expect(stranger.mutation(api.loans.decline, { loanId })).rejects.toThrow("not found");
    }
    await expect(ann.mutation(api.loans.cancel, { loanId })).rejects.toThrow("not found");
    await ann.mutation(api.loans.approve, { loanId });
    await expect(ben.mutation(api.loans.markReturned, { loanId })).rejects.toThrow("not found");
    await ann.mutation(api.loans.markReturned, { loanId });
    expect((await ben.query(api.loans.myRequests, {}))[0].status).toBe("returned");
  });

  test("admin functions refuse everyone else", async () => {
    const { t, ben, ada } = await setup();
    for (const caller of [t, ben]) {
      await expect(caller.query(api.admin.loans, {})).rejects.toThrow();
      await expect(caller.query(api.admin.lenders, {})).rejects.toThrow();
      await expect(caller.query(api.admin.automationProblems, {})).rejects.toThrow();
    }
    const [lender] = await ada.query(api.admin.lenders, {});
    await expect(
      ben.mutation(api.admin.setTrustedLender, { userId: lender._id, trusted: true }),
    ).rejects.toThrow("Only admins");
    await ada.mutation(api.admin.setTrustedLender, { userId: lender._id, trusted: true });
    expect((await ben.query(api.tools.list, {}))[0].trustedLender).toBe(true);
  });

  test("emails are shared only while a loan is approved", async () => {
    const world = await setup();
    const { ann, ben, toolId } = world;
    const loanId = await ben.mutation(api.loans.request, { toolId, ...week });
    const seen = async () => (await ann.query(api.loans.incoming, {}))[0].otherEmail;
    expect(await seen()).toBeUndefined();
    await ann.mutation(api.loans.approve, { loanId });
    expect(await seen()).toBe("ben@example.com");
    await ann.mutation(api.loans.markReturned, { loanId });
    expect(await seen()).toBeUndefined();
  });
});

describe("loan rules", () => {
  test("bad date ranges are refused", async () => {
    const { ben, toolId } = await setup();
    const ask = (startDate: string, endDate: string) =>
      ben.mutation(api.loans.request, { toolId, startDate, endDate });
    await expect(ask("2027-02-30", "2027-03-12")).rejects.toThrow("valid dates");
    await expect(ask("2027-03-01", "2027-03-12")).rejects.toThrow("has passed");
    await expect(ask("2027-03-12", "2027-03-11")).rejects.toThrow("before the start");
    await expect(ask("2027-03-12", "2027-06-11")).rejects.toThrow("up to 30 days");
  });

  test("you can't borrow your own tool", async () => {
    const { ann, toolId } = await setup();
    await expect(ann.mutation(api.loans.request, { toolId, ...week })).rejects.toThrow("your own");
  });

  test("approving one request declines others for the same dates", async () => {
    const { ann, ben, cat, toolId } = await setup();
    const loanId = await ben.mutation(api.loans.request, { toolId, ...week });
    await cat.mutation(api.loans.request, { toolId, startDate: "2027-03-14", endDate: "2027-03-15" });
    await ann.mutation(api.loans.approve, { loanId });
    expect((await cat.query(api.loans.myRequests, {}))[0].status).toBe("declined");
    await expect(cat.mutation(api.loans.request, { toolId, ...week })).rejects.toThrow("already has it");
  });

  test("a late tool stays unavailable until it is returned", async () => {
    const world = await setup();
    const { t, ann, cat, toolId } = world;
    const loanId = await approvedLoan(world);
    vi.setSystemTime(new Date("2027-03-20T09:00:00Z"));
    expect(await t.query(api.tools.listPublic, {})).toEqual([]);
    const wanted = { toolId, startDate: "2027-03-20", endDate: "2027-03-21" };
    await expect(cat.mutation(api.loans.request, wanted)).rejects.toThrow("already has it");
    await ann.mutation(api.loans.markReturned, { loanId });
    await cat.mutation(api.loans.request, wanted);
  });
});

describe("webhooks to n8n", () => {
  const flush = (t: World["t"]) => t.finishAllScheduledFunctions(vi.runAllTimers);

  test("are signed and carry only what the message needs", async () => {
    const { t, ben, toolId } = await setup();
    const loanId = await ben.mutation(api.loans.request, { toolId, ...week });
    await flush(t);
    expect(webhook).toHaveBeenCalledTimes(1);
    const { token } = JSON.parse(webhook.mock.calls[0][1].body);
    expect(await verify(IN, TO_N8N, "notify", token)).toBeNull();
    const claims = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    expect(claims.data).toEqual({
      key: `requested:${loanId}`,
      kind: "requested",
      tool: "Drill",
      ...week,
      firstName: "ann",
      email: "ann@example.com",
    });
  });

  // n8n answers 200 when a workflow crashes, so that must count as a failure too.
  test.each([503, 200])("retry on %i, then show up as a problem", async (status) => {
    const { t, ben, ada, toolId } = await setup();
    webhook.mockImplementation(async () => new Response("", { status }));
    await ben.mutation(api.loans.request, { toolId, ...week });
    await flush(t);
    expect(webhook).toHaveBeenCalledTimes(5);
    const [problem] = await ada.query(api.admin.automationProblems, {});
    expect(problem.detail).toContain(String(status));
  });

  test("that n8n accepts but never confirms are flagged", async () => {
    const { t, ben, ada, toolId } = await setup();
    await ben.mutation(api.loans.request, { toolId, ...week });
    await flush(t);
    vi.setSystemTime(Date.now() + 3 * 60 * 60 * 1000);
    await t.mutation(internal.automation.failStuck, {});
    expect(await ada.query(api.admin.automationProblems, {})).toHaveLength(1);
  });
});

describe("endpoints for n8n", () => {
  test("refuse missing, forged, misdirected and expired tokens", async () => {
    const { t } = await setup();
    const path = "/automation/overdue";
    expect((await t.fetch(path, { method: "GET" })).status).toBe(401);
    expect((await call(t, "GET", path, {}, { secret: OUT })).status).toBe(401);
    expect((await call(t, "GET", path, {}, { audience: TO_N8N })).status).toBe(401);
    expect((await call(t, "GET", path, {}, { purpose: "/automation/claim" })).status).toBe(401);
    const old = await sign(IN, TO_CONVEX, path, {});
    vi.setSystemTime(Date.now() + 10 * 60 * 1000);
    const res = await t.fetch(path, { method: "GET", headers: { Authorization: `Bearer ${old}` } });
    expect(res.status).toBe(401);
  });

  test("remind each borrower once a day, however often they are retried", async () => {
    const world = await setup();
    const { t, ben } = world;
    await approvedLoan(world);
    const due = async () => (await call(t, "GET", "/automation/overdue")).body.reminders;
    expect(await due()).toEqual([]);

    vi.setSystemTime(new Date("2027-03-15T09:00:00Z"));
    const [reminder] = await due();
    expect(Object.keys(reminder).sort()).toEqual(["email", "endDate", "firstName", "key", "tool"]);
    const { key } = reminder;
    expect((await call(t, "POST", "/automation/claim", { key })).body.proceed).toBe(true);
    expect((await call(t, "POST", "/automation/claim", { key })).body.proceed).toBe(false);
    for (let i = 0; i < 2; i++) await call(t, "POST", "/automation/report", { key, status: "sent" });
    await call(t, "POST", "/automation/report", { key, status: "failed", error: "late" });
    expect(await due()).toEqual([]);

    const { activity } = (await ben.query(api.loans.myRequests, {}))[0];
    const reminders = activity.filter((a: { kind: string }) => a.kind === "overdue");
    expect(reminders).toMatchObject([{ status: "sent" }]);

    vi.setSystemTime(new Date("2027-03-16T09:00:00Z"));
    expect(await due()).toHaveLength(1);
  });

  test("let a failed or abandoned reminder be tried again", async () => {
    const world = await setup();
    const { t } = world;
    const loanId = await approvedLoan(world);
    vi.setSystemTime(new Date("2027-03-15T09:00:00Z"));
    const claim = async () =>
      (await call(t, "POST", "/automation/claim", { key: `overdue:${loanId}:2027-03-15` })).body.proceed;
    expect(await claim()).toBe(true);
    await call(t, "POST", "/automation/report", { key: `overdue:${loanId}:2027-03-15`, status: "failed" });
    expect(await claim()).toBe(true);
    vi.setSystemTime(Date.now() + 11 * 60 * 1000);
    expect(await claim()).toBe(true);
  });

  test("won't create reminders for loans that aren't overdue", async () => {
    const world = await setup();
    const loanId = await approvedLoan(world);
    for (const key of [`overdue:${loanId}:2027-03-10`, `overdue:nope:2027-03-10`, "made-up"]) {
      expect((await call(world.t, "POST", "/automation/claim", { key })).body.proceed).toBe(false);
    }
  });

  test("record each workflow failure once and reject bad input", async () => {
    const { t, ada } = await setup();
    const failure = { executionId: "7", workflow: "Reminders", node: "Send", message: "SMTP down" };
    await call(t, "POST", "/automation/failure", failure);
    await call(t, "POST", "/automation/failure", failure);
    expect(await ada.query(api.admin.automationProblems, {})).toHaveLength(1);
    expect((await call(t, "POST", "/automation/report", { key: "x", status: "maybe" })).status).toBe(400);
  });
});
