# AI companies

Four small AI products, each for a fictional company, built on one shared codebase. Every company, person and document here is made up, and every app runs on sample data. This is a portfolio project by Promise Okafor.

| App | Company | What the AI does |
| --- | --- | --- |
| [`apps/helpdesk`](apps/helpdesk) | Larkspur Row Residential, property management | Answers tenant and owner questions from leases and policies only, cites the exact clause, and refuses when the answer isn't written down |
| [`apps/dispatch`](apps/dispatch) | Kestrel Freight Lines, trucking | An agent reads customer emails, looks up shipments with tools, drafts replies and record changes, and waits for a person to approve each one |
| [`apps/ledger`](apps/ledger) | Tallyhouse Accounting | Reads invoices and receipts (PDF or photo) into checked, structured data, sends uncertain fields to a review queue, exports CSV |
| [`apps/clinic`](apps/clinic) | Fernhill Physiotherapy | An MCP server that lets Claude or any MCP client find patients, check availability and book, with the clinic's rules enforced in code |

## Stack

- Next.js 16, React 19, TypeScript, plain CSS per app
- Postgres on Supabase, with pgvector for retrieval
- Google Gemini through the free tier of Google AI Studio (`gemini-2.5-flash` for answers and tools, `gemini-embedding-001` for embeddings). One free key covers chat, tool calling, PDF and image reading, and embeddings.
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
npm run dev -w helpdesk           # http://localhost:4310
```

The other apps: `npm run dev -w dispatch` (4311), `-w ledger` (4312), `-w clinic` (4313). To use Supabase instead of the local database, set `DATABASE_URL` and run the same migrate and ingest commands.

## Protecting the free quota

Public demos on a free model need limits. Every AI call goes through `spend()` in `packages/core/src/limit.ts`: a per-visitor window (by hashed IP) and a daily cap per app, counted in Postgres so they hold across serverless instances. When a limit or the model's own quota is hit, the apps show a "busy, try again in N seconds" state instead of an error.

## Checks

- `npm run eval -w helpdesk` runs the help desk eval set (results in `apps/helpdesk/evals/RESULTS.md`)
- `npm test -w ledger` checks the invoice validation rules
- `node apps/clinic/scripts/smoke.mjs <mcp-url>` exercises the MCP server with the official SDK client
