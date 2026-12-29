// Loads the LendLoop credentials and workflows into n8n. Safe to run again.
// Secrets come from environment variables and are stored encrypted by n8n.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const required = ["CONVEX_SITE_URL", "N8N_WEBHOOK_SECRET", "AUTOMATION_API_SECRET"];
const missing = required.filter((name) => !process.env[name]);
if (missing.length) {
  console.error(`Set these in n8n/.env first: ${missing.join(", ")}`);
  process.exit(1);
}

const { env } = process;
const jwt = (id, name, secret) => ({
  id,
  name,
  type: "jwtAuth",
  data: { keyType: "passphrase", secret, algorithm: "HS256" },
});
const credentials = [
  jwt("lendloopFromConvex", "LendLoop: verify calls from Convex", env.N8N_WEBHOOK_SECRET),
  jwt("lendloopToConvex", "LendLoop: sign calls to Convex", env.AUTOMATION_API_SECRET),
  {
    id: "lendloopSmtp",
    name: "LendLoop: SMTP",
    type: "smtp",
    data: {
      host: env.SMTP_HOST || "mailpit",
      port: Number(env.SMTP_PORT || 1025),
      user: env.SMTP_USER || "",
      password: env.SMTP_PASSWORD || "",
      secure: env.SMTP_SECURE === "true",
      disableStartTls: !env.SMTP_USER,
    },
  },
];

const n8n = (...args) => execFileSync("n8n", args, { stdio: "inherit" });
const source = new URL("./workflows/", import.meta.url);
const temp = mkdtempSync(join(tmpdir(), "lendloop-"));
try {
  const credentialFile = join(temp, "credentials.json");
  writeFileSync(credentialFile, JSON.stringify(credentials), { mode: 0o600 });
  n8n("import:credentials", `--input=${credentialFile}`);

  const siteUrl = env.CONVEX_SITE_URL.replace(/\/$/, "");
  const workflows = readdirSync(source)
    .filter((file) => file.endsWith(".json"))
    .map((file) =>
      JSON.parse(readFileSync(new URL(file, source), "utf8").replaceAll("__CONVEX_SITE_URL__", siteUrl)),
    );
  const workflowFile = join(temp, "workflows.json");
  writeFileSync(workflowFile, JSON.stringify(workflows));
  n8n("import:workflow", `--input=${workflowFile}`);
  for (const id of ["LendLoopNotify01", "LendLoopRemind02"]) {
    n8n("update:workflow", `--id=${id}`, "--active=true");
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
