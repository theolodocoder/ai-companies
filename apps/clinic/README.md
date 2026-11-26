# Fernhill Physiotherapy: MCP server

Fernhill is a fictional physio clinic in Portland. This app gives AI assistants (Claude, Cursor, or any MCP client) safe access to the clinic's schedule through the [Model Context Protocol](https://modelcontextprotocol.io). The assistant can find patients, check open times and book, and the clinic's rules are checked in code on every call, so a confused or tricked model can't double-book, book at lunch, or give someone a service their clinician doesn't offer.

The web page is the clinic's front desk: a day schedule that updates live when an assistant books, your private MCP URL, and a feed of every tool call, including the ones the clinic refused.

## Tools

| Tool | What it does | Changes data |
| --- | --- | --- |
| `find_patient` | Search by name, phone, email or patient id | |
| `create_patient` | Register a new patient, refuses duplicates | yes |
| `list_clinicians` | Who works which days and hours, and what they offer | |
| `list_services` | Appointment types, length and price | |
| `get_availability` | Open start times for a service on a date | |
| `list_appointments` | The booked schedule for a day | |
| `book_appointment` | Book a patient | yes |
| `reschedule_appointment` | Move a booking | yes |
| `cancel_appointment` | Cancel with a reason (marked destructive) | yes |

Every input has a zod schema (ids are enums or patterns, times are `YYYY-MM-DDTHH:MM` in clinic time). Read tools carry `readOnlyHint`, cancel carries `destructiveHint`. Rules enforced in `lib/clinic.ts`: clinician works that day and those hours, service is one they offer, 15-minute grid, no lunch bookings, at least 30 minutes ahead and at most 60 days, no overlap for the clinician or the patient. Bookings take a per-clinician transaction lock so two assistants can't grab the same slot.

## Connect it

Open the front desk page and copy **your private MCP URL** (each visitor gets their own sandbox copy of the clinic, so you can't break anyone else's).

**Claude (claude.ai or Claude Desktop, custom connector):** Settings, Connectors, Add custom connector, name it Fernhill and paste the URL.

**Claude Desktop config file:** Settings, Developer, Edit config, then add:

```json
{
  "mcpServers": {
    "fernhill": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://<your-deployment>/mcp/<your-workspace-id>"]
    }
  }
}
```

Restart Claude Desktop and ask something like: "Find Priya Nair and book her a follow-up with Hannah next Tuesday morning."

**Local stdio server** (no hosting, talks to your own database):

```json
{
  "mcpServers": {
    "fernhill-local": {
      "command": "node",
      "args": ["--env-file=/path/to/ai-companies/.env.local", "/path/to/ai-companies/apps/clinic/mcp-stdio.ts"],
      "env": { "FERNHILL_WORKSPACE": "<workspace id from the page, optional>" }
    }
  }
}
```

## How it's built

- `app/mcp/[ws]/route.ts`: Streamable HTTP endpoint in stateless mode (a fresh server per request, so it runs on Vercel functions without sticky sessions), with a per-workspace rate limit
- `lib/mcp.ts`: tool definitions, validation, and the activity log
- `lib/clinic.ts`: the clinic's rules, shared by every caller
- `mcp-stdio.ts`: the same server over stdio
- `scripts/smoke.mjs`: end-to-end test with the official MCP client (a booking, a reschedule, a cancel, and six calls that must be refused)

Sample data only. Portfolio project by Promise Okafor.
