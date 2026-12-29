# LendLoop

**Borrow what you need. Lend what you don't.**

A neighborhood tool-lending board. Neighbors list tools, ask to borrow them for a date range, and get emails about requests and overdue loans. Built for the Fluence International full-stack take-home assignment.

**Stack:** Next.js (App Router), Clerk, Convex, n8n and TypeScript.

Contents: [Setup](#setup) · [Environment variables](#environment-variables) · [Architecture](#architecture) · [Security](#security-decisions) · [Data minimization](#data-minimization) · [Tests](#tests) · [Production](#what-i-would-change-for-production)

## Setup

You need Node.js 22, Docker, and free Clerk and Convex accounts.

### 1. App

```bash
npm install
```

**Clerk:** create an application. Then go to **JWT templates**, choose the **Convex** preset, and keep the name `convex`. Check that the claims include `email` and `given_name`. Copy the template's **Issuer** address.

**Convex:** run this and leave it running. It creates `.env.local`.

```bash
npx convex dev
```

The first run stops and asks for `CLERK_JWT_ISSUER_DOMAIN`. In a second terminal, make two secrets by running this twice:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Then set the Convex variables:

```bash
npx convex env set CLERK_JWT_ISSUER_DOMAIN "https://your-app.clerk.accounts.dev"
npx convex env set N8N_WEBHOOK_SECRET "first secret"
npx convex env set AUTOMATION_API_SECRET "second secret"
```

Add your two Clerk keys to `.env.local` (see `.env.example`), and start the app:

```bash
npm run dev
```

Open http://localhost:3000 and sign in once. To become an admin:

```bash
npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'
```

In Windows PowerShell, write the last part as `'{\"email\":\"you@example.com\",\"role\":\"admin\"}'`.

### 2. n8n

Copy `n8n/.env.example` to `n8n/.env` and fill it in. Use the same two secrets as above, and make a third for `N8N_ENCRYPTION_KEY`. Then:

```bash
cd n8n
docker compose up -d
```

This imports the credentials and all four workflows, and turns the first two on. Open http://localhost:5678 **and create the owner account before the next step**, because the tunnel makes this address public.

Convex runs in the cloud, so it needs a public address for your n8n:

```bash
docker compose --profile tunnel up -d
docker compose logs tunnel
```

Copy the `trycloudflare.com` address from the log and, from the project root, run:

```bash
npx convex env set N8N_WEBHOOK_URL "https://your-address.trycloudflare.com/webhook/lendloop-notify"
```

The address changes whenever the tunnel restarts. After you change `n8n/.env` or a workflow file, run `docker compose up -d --force-recreate`.

### 3. Try it

1. Sign in as one person and list a tool.
2. In a private window, sign in as someone else and request it.
3. Read the email in Mailpit at http://localhost:8025. The loan shows "Request email sent just now".
4. Approve the request. To test a reminder, change the loan's `startDate` and `endDate` to past dates in the Convex dashboard. Then open **LendLoop 2: Overdue reminders** in n8n and run it from **Run now**.
5. Run it again. No second email is sent.

## Environment variables

| Where | Name | What it is |
| --- | --- | --- |
| `.env.local` | `NEXT_PUBLIC_CONVEX_URL`, `CONVEX_DEPLOYMENT` | Written by `npx convex dev` |
| `.env.local` | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Clerk API keys |
| Convex | `CLERK_JWT_ISSUER_DOMAIN` | Whose sign-in tokens Convex accepts |
| Convex | `N8N_WEBHOOK_URL` | Where Convex sends notifications |
| Convex and n8n | `N8N_WEBHOOK_SECRET` | Signs messages from Convex to n8n |
| Convex and n8n | `AUTOMATION_API_SECRET` | Signs calls from n8n to Convex |
| n8n | `CONVEX_SITE_URL` | Convex HTTP address, ending in `.convex.site` |
| n8n | `N8N_ENCRYPTION_KEY` | Encrypts stored credentials |
| n8n | `SMTP_*` | Mail server. Empty means Mailpit |

## Architecture

```
Browser ── Clerk token ──> Convex functions ──> Convex database
                             │         ▲
        signed webhook       │         │  signed calls:
        (request changed)    ▼         │  overdue, claim, report, failure
                               n8n ──> email
```

| Path | Contents |
| --- | --- |
| `app/`, `components/` | Pages and interface |
| `convex/tools.ts`, `loans.ts`, `admin.ts` | Everything the browser can call |
| `convex/lib/access.ts` | The access checks they share |
| `convex/automation.ts`, `http.ts` | Both directions of the n8n integration |
| `convex/lib/tokens.ts` | Signing and verifying |
| `n8n/workflows/` | Exported workflows, without secrets |

### Workflows

1. **Request notification** runs when a request is created, approved, declined, cancelled or returned.
2. **Overdue reminders** runs daily at 09:00.
3. **Error handler** runs when either of those fails, and records it in Convex.
4. **Signed call to Convex** is shared by the other three, so signing exists in one place.

### How a message is sent exactly when it should be

Changing a loan and queuing its notification happen in one Convex transaction, so one can't happen without the other. Each notification has a unique key, such as `approved:<loan>` or `overdue:<loan>:<day>`.

Just before sending, n8n **claims** the key. Convex runs mutations one after another, so if a retry races the original, only one is told to proceed. n8n then **reports** the result. Repeating a report changes nothing.

| If this fails | This happens |
| --- | --- |
| n8n is down or its workflow crashes | Convex retries after 30 seconds, 2 minutes, 10 minutes and 1 hour |
| Convex is unreachable from n8n | Each call is tried 3 times, then n8n answers 503 and Convex retries later |
| The mail server is down | n8n tries 3 times, then reports the failure |
| n8n accepts a message but never reports back | An hourly job flags it once it is 2 hours old |

Every final failure appears under **Automation problems** on the Admin page. If Convex itself is down, the failed run is still visible in n8n's execution list.

n8n answers 200 even when a workflow crashes partway through. Convex therefore only accepts an explicit 202, which the workflow sends after its claim succeeds.

**Known gap:** if n8n crashes after the mail server accepts an email but before it reports, that email can be sent again. Closing the gap needs a mail provider with idempotency keys.

## Security decisions

- **Access is enforced in Convex.** Every public function checks the caller itself. Hiding a button is only for convenience, and so is the redirect in `proxy.ts`.
- **Nobody can make themselves an admin.** Roles live in the database and are changed only by an internal function that browsers can't reach.
- **Admins get only what the brief lists.** They can remove listings, see all loans and mark trusted lenders. They can't edit someone's listing or answer their requests.
- **Errors don't leak.** Asking for someone else's loan gives the same "not found" as asking for one that doesn't exist.
- **Messages are signed in both directions** with HMAC-SHA256, as JWTs that expire in 5 minutes. I chose JWTs because n8n can verify them using a stored credential, with no secret in the workflow and no custom crypto code.
- **Each direction has its own secret.** Each token also names its audience and purpose, so a token for one endpoint is refused by the others.
- **A replayed token does no harm.** Claims and reports are idempotent.
- **Secrets stay out of the repository.** Convex holds them as environment variables. n8n stores them encrypted, and its workflows can't read environment variables.

## Data minimization

- Signed-out visitors get tool names and categories. The query returns nothing else, so there is nothing hidden in the response.
- Neighbors see first names only.
- An email address is shown to the other person only while a loan is approved, because they need to arrange a handover.
- n8n receives the recipient's first name and email, the tool and the dates. It doesn't receive the other person's name, the tool's description or any user ID.
- n8n doesn't keep data from successful runs. Failed runs are kept so they can be investigated, and they do contain that one message.

## Choices I made

- Only the lender can mark a loan as returned, since they know whether they have the tool.
- Approving a request declines others that overlap with it, and tells those people.
- A late tool stays unavailable until it is returned.
- Deleting a listing hides it, so past loans still make sense. Open requests are declined.
- Dates are whole days in UTC. A loan becomes overdue the day after its end date.

## Tests

```bash
npm test
npm run typecheck
```

The tests cover the access rules, date conflicts, signature checks, retries and idempotency.

## What I would change for production

- **Hosting:** run n8n on a private host with a stable domain and Postgres, and expose only its webhook path. The tunnel is for development.
- **Email:** use a provider with idempotency keys and bounce handling, and let people unsubscribe from non-essential messages.
- **Secrets:** keep them in a secrets manager and accept two keys at once during rotation.
- **Audit log:** record who changed what, especially admin actions.
- **Alerts:** send failures to an on-call channel, and add error tracking such as Sentry.
- **Privacy:** delete closed loans after a set period, and handle Clerk's user-deleted webhook.
- **Abuse:** add rate limits per user, and pagination beyond the current 200 tools.
- **Neighborhoods:** limit each person to their own area. Everyone currently shares one board.
- **Time zones:** store one per neighborhood, so "overdue" follows local time.

## Use of AI

This project was built with an AI assistant (Claude), which the assignment allows.
