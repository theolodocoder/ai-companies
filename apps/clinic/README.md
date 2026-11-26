# Fernhill Physiotherapy: practice software with an MCP server and an AI receptionist

Fernhill is a fictional physio clinic in Portland. This app is the software it runs on: the front desk schedule, patients, a waitlist that fills cancellations, automatic reminders, reports, an online booking page with an AI receptionist, and a Model Context Protocol (MCP) server so Claude or any MCP client can work with the schedule under rules the clinic controls.

## What it does

- **Schedule**: a day board by clinician with lunch and working hours. Check patients in, complete visits, mark no-shows, reschedule and cancel. Bookings from the website and from AI assistants are marked, and the board refreshes on its own.
- **Booking**: find a patient or register a new one, pick a service and clinician, and choose from live open times. The same rules apply to the front desk, the website and assistants.
- **Patients**: visit history, no-shows, notes, messages and waitlist entries for each patient.
- **Waitlist fill**: when an appointment is cancelled, the first waiting patient it suits (same service, the clinician they asked for, inside their dates, morning or afternoon) is offered the slot by text or email straight away.
- **Messages**: confirmations when booked, reminders before each visit (hours set in settings), cancellation notices and waitlist offers. In the sandbox they're logged, never sent.
- **Reports**: completed visits, no-show rate, billing, average visit, clinician utilisation, revenue by service, and how bookings came in (front desk, online, AI assistant).
- **Online booking page** (`/book`): what patients see on the clinic's site. Pick a service and time, or ask the booking assistant.
- **AI assistants (MCP)**: your private MCP URL, connection steps for Claude and Claude Desktop, permission switches, connected clients, a live feed of every call (including refusals), and a tool runner.

## The MCP server

`app/mcp/[ws]/route.ts` serves Streamable HTTP in stateless mode (a fresh server per request, so it runs on serverless functions), and `mcp-stdio.ts` serves the same tools over stdio.

| Tool | Permission |
| --- | --- |
| `find_patient`, `list_clinicians`, `list_services`, `get_availability`, `list_appointments` | Read |
| `create_patient`, `book_appointment`, `reschedule_appointment` | Book |
| `cancel_appointment` (marked destructive) | Cancel, off by default |

Every input is validated with zod. Clinic rules are enforced in `lib/clinic.ts` for every caller: working days and hours, lunch, 15-minute grid, 30 minutes to 60 days ahead, the clinician must offer the service, no double booking for clinician or patient, and a per-clinician transaction lock so two assistants can't take the same slot. Permissions are read from the database on every call. Assistant bookings are recorded with their channel, get the same confirmation and reminder messages, and show up in reports.

## The AI receptionist

`app/api/assistant/route.ts` runs Gemini (free tier) as an MCP client of the clinic's own server, with the read tools only. It picks the right service, finds open times and suggests up to three slots as cards. The patient books with the form, so the assistant never handles personal details or patient records. It doesn't give medical advice and sends anything urgent to 911.

## Checks

`node scripts/smoke.mjs <your MCP URL>` exercises the server with the official MCP client: a booking and a reschedule, six calls the clinic must refuse (slot taken, wrong clinician, lunch, off the grid, bad input) and a cancel that permissions block.

Sample data only. Portfolio project by Promise Okafor.
