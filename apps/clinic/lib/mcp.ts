import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { sql } from "@ai/core/db";
import * as clinic from "./clinic.ts";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").describe("Clinic-local date, YYYY-MM-DD");
const localTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Use YYYY-MM-DDTHH:MM").describe("Clinic-local start time (America/Los_Angeles), e.g. 2026-12-02T10:30");
const clinicianId = z.enum(["hruiz", "tlind", "mtana", "jpier"]).describe("Clinician id from list_clinicians");
const serviceId = z.enum(["initial", "followup", "postop", "needling", "massage", "telehealth"]).describe("Service id from list_services");
const patientId = z.string().regex(/^P-\d{3}$/).describe("Patient id like P-007, from find_patient");

const INSTRUCTIONS = `Fernhill Physiotherapy front desk (Portland, OR). All times are clinic-local (America/Los_Angeles).
Typical flow: find_patient (or create_patient) -> list_services -> get_availability -> book_appointment.
Confirm the patient, time and clinician with the user before booking, rescheduling or cancelling.`;

/** Builds an MCP server bound to one clinic workspace. Every call is validated, then logged for the front desk. */
export function buildServer(ws: string, client: string) {
  const server = new McpServer({ name: "fernhill-physio", version: "1.0.0" }, { instructions: INSTRUCTIONS });

  const tool = <S extends z.ZodRawShape>(
    name: string,
    config: { title: string; description: string; input: S; readOnly?: boolean; destructive?: boolean; perm: "read" | "book" | "cancel" },
    run: (args: z.infer<z.ZodObject<S>>) => Promise<unknown>,
    summarize: (args: z.infer<z.ZodObject<S>>, result: any) => string,
  ) => {
    server.registerTool(
      name,
      {
        title: config.title,
        description: config.description,
        inputSchema: config.input,
        annotations: { readOnlyHint: !!config.readOnly, destructiveHint: !!config.destructive, idempotentHint: !!config.readOnly, openWorldHint: false },
      },
      (async (args: z.infer<z.ZodObject<S>>) => {
        try {
          // The clinic decides what assistants may do (Integrations page). Checked on every call, not once per session.
          const [w] = await sql`select mcp_permissions from fernhill.workspaces where id = ${ws}`;
          if (!w?.mcp_permissions?.[config.perm])
            throw new clinic.ClinicError(
              { read: "This clinic hasn't allowed assistants to read its schedule.", book: "This clinic hasn't allowed assistants to book or reschedule. Ask the person to call (503) 555-0150.", cancel: "This clinic hasn't allowed assistants to cancel appointments. Ask the person to call (503) 555-0150." }[config.perm],
            );
          const result = await run(args);
          await sql`insert into fernhill.mcp_log (ws, client, tool, args, ok, summary) values (${ws}, ${client}, ${name}, ${sql.json(args as never)}, true, ${summarize(args, result)})`;
          return { content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }] };
        } catch (e) {
          const msg = e instanceof clinic.ClinicError ? e.message : "Something went wrong on the clinic's side. Try again.";
          if (!(e instanceof clinic.ClinicError)) console.error(name, e);
          await sql`insert into fernhill.mcp_log (ws, client, tool, args, ok, summary) values (${ws}, ${client}, ${name}, ${sql.json(args as never)}, false, ${msg})`;
          return { content: [{ type: "text" as const, text: msg }], isError: true };
        }
      }) as never,
    );
  };

  tool("list_clinicians", { perm: "read", title: "List clinicians", description: "Clinicians with their focus, working days and hours, and the services each one offers.", input: {}, readOnly: true }, () => clinic.listClinicians(ws), (_, r) => `Listed ${r.length} clinicians`);

  tool("list_services", { perm: "read", title: "List services", description: "Appointment types with duration and price.", input: {}, readOnly: true }, () => clinic.listServices(ws), (_, r) => `Listed ${r.length} services`);

  tool(
    "find_patient",
    { perm: "read", title: "Find patient", description: "Search patients by name, email, phone number or patient id. Returns up to 10 matches.", input: { query: z.string().trim().min(2).max(80) }, readOnly: true },
    (a) => clinic.findPatients(ws, a.query),
    (a, r) => `Searched "${a.query}", ${r.length} found`,
  );

  tool(
    "create_patient",
    {
      perm: "book", title: "Create patient",
      description: "Register a new patient. Check find_patient first to avoid duplicates.",
      input: {
        name: z.string().trim().min(3).max(80),
        dob: date.describe("Date of birth, YYYY-MM-DD"),
        phone: z.string().trim().regex(/^[\d\s()+.-]{7,20}$/, "Phone number, digits only plus spaces, ( ) + . -"),
        email: z.email().optional(),
      },
    },
    (a) => clinic.createPatient(ws, a),
    (a, r) => `Registered ${a.name} as ${r.id}`,
  );

  tool(
    "get_availability",
    { perm: "read", title: "Get availability", description: "Open start times on a date for a service, for every clinician who offers it (or one clinician).", input: { date, service_id: serviceId, clinician_id: clinicianId.optional() }, readOnly: true },
    (a) => clinic.availability(ws, a.date, a.service_id, a.clinician_id),
    (a, r) => `Checked ${a.service_id} on ${a.date}: ${r.reduce((n: number, c: any) => n + c.open_times.length, 0)} open times`,
  );

  tool(
    "list_appointments",
    { perm: "read", title: "List appointments", description: "The booked schedule for a date, optionally for one clinician.", input: { date, clinician_id: clinicianId.optional() }, readOnly: true },
    (a) => clinic.listAppointments(ws, a.date, a.clinician_id),
    (a, r) => `Listed ${r.length} appointments on ${a.date}`,
  );

  tool(
    "book_appointment",
    {
      perm: "book", title: "Book appointment",
      description: "Book a patient with a clinician. Fails with a clear reason if the slot is taken, outside hours, at lunch, or the clinician doesn't offer the service.",
      input: { patient_id: patientId, clinician_id: clinicianId, service_id: serviceId, starts_at: localTime, notes: z.string().max(300).optional() },
    },
    (a) => clinic.book(ws, { patientId: a.patient_id, clinicianId: a.clinician_id, serviceId: a.service_id, startsAt: a.starts_at, notes: a.notes }, client, "assistant"),
    (_, r) => `Booked ${r.patient} with ${r.clinician}, ${r.when}`,
  );

  tool(
    "reschedule_appointment",
    { perm: "book", title: "Reschedule appointment", description: "Move an existing appointment to a new start time, same clinician and service.", input: { appointment_id: z.number().int().positive(), new_starts_at: localTime } },
    (a) => clinic.reschedule(ws, a.appointment_id, a.new_starts_at, client),
    (_, r) => `Moved ${r.patient} from ${r.from} to ${r.to}`,
  );

  tool(
    "cancel_appointment",
    { perm: "cancel", title: "Cancel appointment", description: "Cancel an appointment. Ask the user for the reason first.", input: { appointment_id: z.number().int().positive(), reason: z.string().trim().min(3).max(200) }, destructive: true },
    (a) => clinic.cancel(ws, a.appointment_id, a.reason, client),
    (_, r) => `Cancelled appointment ${r.appointment_id} (${r.cancelled})`,
  );

  return server;
}
