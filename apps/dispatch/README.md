# Kestrel Freight Lines: AI ops inbox and customer portal

Kestrel is a fictional trucking company. This app is the software its ops team and customers use: a shared inbox where an AI agent prepares the work, a load board, tracking, appointments, claims, quotes, and a customer portal. Switch between the dispatcher (Jordan Kim) and a customer (Dana Whitfield at Brightwell Home Goods) from the menu at the bottom left.

## What it does

**Ops console**
- **Inbox**: email threads with reply-time targets, views for open, needs approval, mine and done. Each thread shows the agent's work step by step, what it wants to do, and the load and customer next to it.
- **Loads, tracking board, appointments**: every load with its tracking timeline, at-risk loads, deliveries without an appointment, upcoming pickups. Dispatchers add tracking updates (in transit, delay with new ETA, exception, delivered with the POD signer).
- **Customers**: on-time rate, revenue, open emails, claims and quotes per account.
- **Claims and quotes**: the claim and quote pipeline, with a rate calculator that uses the same rate table as the agent.
- **Agent and policies**: what the agent may do on its own (per action), auto-drafting on arrival, the reply-time target, and the policies the agent reads before it answers. Ops edits the policies in plain text.
- **Email intake**: an inbound webhook for Postmark, Mailgun or SendGrid, and a test inbox.
- **Audit log**: every agent step, approval, change and setting, with who did it.

**Customer portal**: track shipments, open the signed proof of delivery, send requests, and request quotes. Requests land in the ops inbox and the agent drafts the answer straight away.

## The agent

`lib/agent.ts` is a tool-calling loop on Gemini (free tier), up to 8 turns per thread:

| Tool | What it does |
| --- | --- |
| `find_customer`, `list_shipments`, `get_shipment`, `check_eta`, `get_proof_of_delivery` | Read the sender's own account and loads |
| `get_policy` | Read the policy before answering about it |
| `estimate_quote`, `propose_quote` | Price a lane from the rate table in `lib/rates.ts` (the model never sets a price) |
| `propose_shipment_update` | Delivery window, receiving contact or a note, nothing else |
| `propose_claim` | Open a claim on a delivered load |
| `draft_reply` | The email back, ends the run |

Guardrails are in code: shipment tools only see the sender's own account (someone asking about another customer's load gets nothing), the agent can't change status or address at all, every proposal is a row that waits for approval unless that action is set to run on its own, and approvals re-check status inside a transaction so a double click runs once. Email text is treated as untrusted input.

When an email arrives (webhook, portal or test inbox) and auto-draft is on, the agent runs in the background after the response is sent (`after()` in Next.js), so the draft is waiting when a dispatcher opens the thread. Manual runs stream each step to the browser as it happens.

## Checks

- `npm test -w dispatch` checks the rate table (distances, LTL minimum, full-truck pricing over 10 pallets, accessorials, refusals).
- The inbound webhook accepts simple JSON or Postmark's field names, rejects unknown keys (401) and bad payloads (422).

Sample data only. Portfolio project by Promise Okafor.
