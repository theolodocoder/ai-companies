# AI companies

Four small AI products, each for a fictional company, built on one shared codebase. Every company, person and document here is made up, and every app runs on sample data. This is a portfolio project by Promise Okafor.

| App | Company | The product | The AI and automation |
| --- | --- | --- | --- |
| [`apps/helpdesk`](apps/helpdesk), [live](https://larkspur-row.vercel.app) | Larkspur Row Residential, property management | Resident portal, owner portal, management console | Cited answers that refuse instead of guessing, maintenance triage, a knowledge base that grows from unanswered questions, a website widget |
| [`apps/dispatch`](apps/dispatch), [live](https://kestrel-freight-two.vercel.app) | Kestrel Freight Lines, trucking | Ops console (inbox, loads, tracking, claims, quotes) and customer portal | A tool-using agent that drafts replies, quotes, claims and record changes for approval, auto-drafting on arrival, an email webhook |
| [`apps/ledger`](apps/ledger), [live](https://tallyhouse.vercel.app) | Tallyhouse Accounting | Firm console for four clients and a client portal | Invoice and receipt extraction with bookkeeping checks, duplicate detection, vendor rules, bank matching, receipt requests, QuickBooks export |
| [`apps/clinic`](apps/clinic), [live](https://fernhill-physio.vercel.app) | Fernhill Physiotherapy | Front desk schedule, patients, waitlist, reports, online booking | An MCP server with enforced permissions, an AI receptionist that uses it, waitlist fill and reminders |

Each app has a README with what it does, how the AI part works, and its checks.

## Stack

- Next.js 16, React 19, TypeScript, plain CSS per app
- Postgres on Supabase, with pgvector for retrieval
- Google Gemini through the free tier of Google AI Studio (`gemini-embedding-001` for embeddings). One free key covers chat, tool calling, PDF and image reading, and embeddings. The chat model is set with `GEMINI_MODEL`. The live demos use `gemini-3.1-flash-lite`, because the free tier allows only 20 requests a day on `gemini-3.8-flash`, and every call falls back to another model when the first one is busy.
- Model Context Protocol TypeScript SDK (Streamable HTTP and stdio)
- Vercel for hosting

Shared code lives in [`packages/core`](packages/core): a small Gemini client (plain `fetch`), the database client, per-visitor rate limits, and the workspace cookie that gives every visitor a private copy of the sample data.

## Run it locally

```bash
npm install
cp .env.example .env.local        # add your free Gemini key
brew install postgresql@18 pgvector   # once, on macOS
npm run db:local                  # local Postgres on :5433 with data in .pgdata. Leave it running.
npm run db:migrate
npm run ingest -w helpdesk        # embed the Larkspur documents
npm run seed -w ledger -- --process   # read the Tallyhouse sample documents with Gemini
npm run dev -w helpdesk           # http://localhost:4310
```

The other apps: `npm run dev -w dispatch` (4311), `-w ledger` (4312), `-w clinic` (4313). To use Supabase instead of the local database, set `DATABASE_URL` and run the same migrate and ingest commands.

## Protecting the free quota

Public demos on a free model need limits. Every AI call goes through `spend()` in `packages/core/src/limit.ts`: a per-visitor window (by hashed IP) and a daily cap per app, counted in Postgres so they hold across serverless instances. When a limit or the model's own quota is hit, the apps show a "busy, try again in N seconds" state instead of an error.

## Checks

- `npm run eval -w helpdesk` runs the help desk eval set (results in `apps/helpdesk/evals/RESULTS.md`)
- `npm test -w ledger` checks the invoice validation rules
- `node apps/clinic/scripts/smoke.mjs <mcp-url>` exercises the MCP server with the official SDK client
