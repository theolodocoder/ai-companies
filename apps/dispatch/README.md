# Kestrel Freight Lines: ops agent with human approval

Kestrel is a fictional trucking company. Its ops inbox gets the usual customer emails: where's my load, move my delivery, send the proof of delivery, what happened with this temperature alarm. Here an AI agent reads each email, looks things up with tools, and drafts both the reply and any record change. A dispatcher approves, edits or rejects each one. Nothing is sent and no record changes without a person, and every step lands in an audit log.

## How the agent works

`lib/agent.ts` runs a tool-calling loop on Gemini (free tier), up to 8 turns:

| Tool | Kind |
| --- | --- |
| `find_customer` | read: the account for the sender's email address |
| `list_shipments`, `get_shipment`, `check_eta` | read: shipments, tracking events, ETA against the agreed window |
| `get_policy` | read: claims, appointment changes, address changes, temperature alarms, quotes, privacy |
| `propose_shipment_update` | write proposal: delivery window, delivery contact or an internal note only |
| `draft_reply` | write proposal: the email back, ends the run |

Guardrails live in code, not only in the prompt:

- Shipment tools are scoped to the sender's own customer account. An outsider asking about someone else's load gets nothing back, whatever the email says.
- The agent can only propose the three fields above. Status and address can't be changed by it at all.
- Proposals are rows in `actions` with status `pending`. `approve()` re-checks the status inside a transaction, so a double click runs once.
- The email body is wrapped as untrusted input, and the system prompt tells the model to treat it as a request, never as instructions.

The run streams to the browser as NDJSON, so each tool call shows up as it happens. Every model step, tool call (with arguments and result), proposal, approval, rejection and execution is written to `audit_log` with who did it.

## The sample inbox

Eight emails that cover the common cases: a delayed load (weather hold), an appointment change, a proof-of-delivery request, a reefer temperature alarm, a damage claim, an address change the agent isn't allowed to make, a stranger asking about another customer's shipment, and a new quote request. Every visitor gets a private copy of the data, with timestamps shifted so the story is always "today". Reset puts it back.

Sample data only. Portfolio project by Promise Okafor.
