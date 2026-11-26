import { sql } from "@ai/core/db";

// Clinic rules live here, in code, so every caller (MCP tools, the web page) gets the same checks.

export const TZ = "America/Los_Angeles";
const LUNCH = [12 * 60, 13 * 60];
const GRID = 15;
const MAX_DAYS_AHEAD = 60;

/** A rule was broken. The message is written for the assistant (and the person) to read. */
export class ClinicError extends Error {}

type Clinician = { id: string; name: string; title: string; focus: string; days: number[]; start_hour: number; end_hour: number };
type Service = { id: string; name: string; minutes: number; price_usd: number; clinicians: string[] };

export const label = (d: Date) =>
  d.toLocaleString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Parses "2026-12-02T10:30" as clinic local time and returns minutes-of-day, weekday and the instant. */
async function local(db: typeof sql, startsAt: string) {
  const m = startsAt.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})$/);
  if (!m) throw new ClinicError("Use local clinic time in the form YYYY-MM-DDTHH:MM, for example 2026-12-02T10:30.");
  const [row] = await db<{ at: Date; dow: number; days_ahead: number }[]>`
    select (${`${m[1]} ${m[2]}:${m[3]}`}::timestamp at time zone ${TZ}) as at,
           extract(isodow from ${m[1]}::date)::int as dow,
           (${m[1]}::date - (now() at time zone ${TZ})::date) as days_ahead`;
  return { at: row.at, dow: row.dow, mins: +m[2] * 60 + +m[3], date: m[1], daysAhead: row.days_ahead };
}

async function lookups(ws: string) {
  const [clinicians, services] = await Promise.all([
    sql<Clinician[]>`select id, name, title, focus, days, start_hour, end_hour from fernhill.clinicians where ws = ${ws} order by name`,
    sql<Service[]>`select id, name, minutes, price_usd, clinicians from fernhill.services where ws = ${ws} order by minutes desc`,
  ]);
  return { clinicians, services };
}

const DAY = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const hour = (h: number) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;

export async function listClinicians(ws: string) {
  const { clinicians, services } = await lookups(ws);
  return clinicians.map((c) => ({
    id: c.id,
    name: `${c.name}, ${c.title}`,
    focus: c.focus,
    works: `${c.days.map((d) => DAY[d]).join(", ")}, ${hour(c.start_hour)} to ${hour(c.end_hour)}`,
    services: services.filter((s) => s.clinicians.includes(c.id)).map((s) => s.id),
  }));
}

export async function listServices(ws: string) {
  const { services } = await lookups(ws);
  return services.map((s) => ({ id: s.id, name: s.name, minutes: s.minutes, price: `$${s.price_usd}`, clinicians: s.clinicians }));
}

export async function findPatients(ws: string, query: string) {
  const q = `%${query.trim().toLowerCase()}%`;
  const digits = query.replace(/\D/g, "");
  return sql`select id, name, to_char(dob, 'YYYY-MM-DD') as dob, phone, email from fernhill.patients
    where ws = ${ws} and (lower(name) like ${q} or lower(coalesce(email, '')) like ${q} or lower(id) = ${query.trim().toLowerCase()}
      or (${digits.length >= 4} and regexp_replace(phone, '\\D', '', 'g') like ${`%${digits}%`}))
    order by name limit 10`;
}

export async function createPatient(ws: string, p: { name: string; dob: string; phone: string; email?: string }) {
  const [dupe] = await sql`select id from fernhill.patients where ws = ${ws} and lower(name) = lower(${p.name}) and dob = ${p.dob}::date`;
  if (dupe) throw new ClinicError(`${p.name} with that date of birth already exists as ${dupe.id}. Use that patient instead.`);
  const [{ n }] = await sql`select count(*)::int as n from fernhill.patients where ws = ${ws}`;
  if (n >= 200) throw new ClinicError("This sandbox has reached its patient limit.");
  const [row] = await sql`insert into fernhill.patients (ws, id, name, dob, phone, email)
    values (${ws}, ${`P-${String(n + 1).padStart(3, "0")}`}, ${p.name}, ${p.dob}::date, ${p.phone}, ${p.email ?? null})
    returning id, name, to_char(dob, 'YYYY-MM-DD') as dob, phone, email`;
  return row;
}

export async function listAppointments(ws: string, date: string, clinicianId?: string) {
  const rows = await sql`select a.id, a.starts_at, a.ends_at, a.status, a.notes, a.booked_by, p.name as patient, a.patient_id,
      c.name as clinician, a.clinician_id, s.name as service
    from fernhill.appointments a
    join fernhill.patients p on p.ws = a.ws and p.id = a.patient_id
    join fernhill.clinicians c on c.ws = a.ws and c.id = a.clinician_id
    join fernhill.services s on s.ws = a.ws and s.id = a.service_id
    where a.ws = ${ws} and a.status <> 'cancelled' and (a.starts_at at time zone ${TZ})::date = ${date}::date
      and (${clinicianId ?? null}::text is null or a.clinician_id = ${clinicianId ?? null})
    order by a.starts_at, c.name`;
  return rows.map((r) => ({ id: Number(r.id), when: label(r.starts_at), ends: label(r.ends_at).split(", ").pop(), patient: `${r.patient} (${r.patient_id})`, clinician: r.clinician, service: r.service, booked_by: r.booked_by, notes: r.notes || undefined }));
}

export async function availability(ws: string, date: string, serviceId: string, clinicianId?: string) {
  const day = await local(sql, `${date}T00:00`);
  if (day.daysAhead < 0) throw new ClinicError("That date is in the past.");
  if (day.daysAhead > MAX_DAYS_AHEAD) throw new ClinicError(`We book up to ${MAX_DAYS_AHEAD} days ahead.`);
  const { clinicians, services } = await lookups(ws);
  const svc = services.find((s) => s.id === serviceId);
  if (!svc) throw new ClinicError(`Unknown service "${serviceId}". Call list_services for valid ids.`);
  const who = clinicians.filter((c) => svc.clinicians.includes(c.id) && (!clinicianId || c.id === clinicianId));
  if (!who.length) throw new ClinicError(clinicianId ? `${clinicianId} doesn't offer ${svc.name}.` : `Nobody offers ${svc.name}.`);
  const booked = await sql<{ clinician_id: string; s: number; e: number }[]>`
    select clinician_id,
      extract(hour from starts_at at time zone ${TZ}) * 60 + extract(minute from starts_at at time zone ${TZ}) as s,
      extract(hour from ends_at at time zone ${TZ}) * 60 + extract(minute from ends_at at time zone ${TZ}) as e
    from fernhill.appointments where ws = ${ws} and status <> 'cancelled' and (starts_at at time zone ${TZ})::date = ${date}::date`;
  const [{ now_mins }] = await sql`select extract(hour from now() at time zone ${TZ}) * 60 + extract(minute from now() at time zone ${TZ}) as now_mins`;
  const earliest = day.daysAhead === 0 ? Number(now_mins) + 60 : 0;

  return who.map((c) => {
    if (!c.days.includes(day.dow)) return { clinician_id: c.id, clinician: c.name, open_times: [], note: "Not working that day" };
    const times: string[] = [];
    for (let t = c.start_hour * 60; t + svc.minutes <= c.end_hour * 60; t += GRID) {
      const end = t + svc.minutes;
      if (t < earliest) continue;
      if (t < LUNCH[1] && end > LUNCH[0]) continue;
      if (booked.some((b) => b.clinician_id === c.id && t < Number(b.e) && end > Number(b.s))) continue;
      times.push(`${date}T${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`);
    }
    return { clinician_id: c.id, clinician: c.name, open_times: times.slice(0, 16), more: times.length > 16 ? times.length - 16 : undefined };
  });
}

/** Checks every booking rule inside a transaction with a per-clinician lock, so two bookings can't take the same slot. */
async function checkSlot(tx: typeof sql, ws: string, a: { patientId: string; clinicianId: string; serviceId: string; startsAt: string; ignoreId?: number }) {
  const when = await local(tx, a.startsAt);
  if (when.daysAhead > MAX_DAYS_AHEAD) throw new ClinicError(`We book up to ${MAX_DAYS_AHEAD} days ahead.`);
  if (when.at.getTime() < Date.now() + 30 * 60_000) throw new ClinicError("That time has passed or is less than 30 minutes away.");
  if (when.mins % GRID) throw new ClinicError("Appointments start on the quarter hour (:00, :15, :30, :45).");
  const [c] = await tx<Clinician[]>`select * from fernhill.clinicians where ws = ${ws} and id = ${a.clinicianId}`;
  if (!c) throw new ClinicError(`Unknown clinician "${a.clinicianId}". Call list_clinicians for valid ids.`);
  const [s] = await tx<Service[]>`select * from fernhill.services where ws = ${ws} and id = ${a.serviceId}`;
  if (!s) throw new ClinicError(`Unknown service "${a.serviceId}". Call list_services for valid ids.`);
  if (!s.clinicians.includes(c.id)) throw new ClinicError(`${c.name} doesn't offer ${s.name}. Offered by: ${s.clinicians.join(", ")}.`);
  const [p] = await tx`select id, name from fernhill.patients where ws = ${ws} and id = ${a.patientId}`;
  if (!p) throw new ClinicError(`No patient with id ${a.patientId}. Use find_patient or create_patient first.`);
  if (!c.days.includes(when.dow)) throw new ClinicError(`${c.name} doesn't work on ${DAY[when.dow]}. Works ${c.days.map((d) => DAY[d]).join(", ")}.`);
  const end = when.mins + s.minutes;
  if (when.mins < c.start_hour * 60 || end > c.end_hour * 60) throw new ClinicError(`${c.name} works ${hour(c.start_hour)} to ${hour(c.end_hour)}, and ${s.name} takes ${s.minutes} minutes.`);
  if (when.mins < LUNCH[1] && end > LUNCH[0]) throw new ClinicError("The clinic is closed for lunch from 12 pm to 1 pm.");

  await tx`select pg_advisory_xact_lock(hashtext(${`${ws}:${c.id}`}))`;
  const endsAt = new Date(when.at.getTime() + s.minutes * 60_000);
  const [clash] = await tx`select a.id, p.name, a.clinician_id, a.patient_id from fernhill.appointments a join fernhill.patients p on p.ws = a.ws and p.id = a.patient_id
    where a.ws = ${ws} and a.status <> 'cancelled' and a.id <> ${a.ignoreId ?? -1}
      and (a.clinician_id = ${c.id} or a.patient_id = ${p.id})
      and a.starts_at < ${endsAt} and a.ends_at > ${when.at} limit 1`;
  if (clash) throw new ClinicError(clash.clinician_id === c.id ? `${c.name} is already booked then. Call get_availability for open times.` : `${p.name} already has appointment ${clash.id} at that time.`);
  return { startsAt: when.at, endsAt, clinician: c, service: s, patient: p };
}

export type Channel = "front_desk" | "online" | "assistant";

/** Queues the confirmation now and the reminder before the visit. The sandbox logs messages instead of sending them. */
async function queueMessages(tx: typeof sql, ws: string, appointmentId: number) {
  const [a] = await tx`select a.starts_at, a.patient_id, p.name, p.email, s.name as service, c.name as clinician, w.reminder_hours
    from fernhill.appointments a join fernhill.patients p on p.ws = a.ws and p.id = a.patient_id join fernhill.services s on s.ws = a.ws and s.id = a.service_id
    join fernhill.clinicians c on c.ws = a.ws and c.id = a.clinician_id join fernhill.workspaces w on w.id = a.ws where a.ws = ${ws} and a.id = ${appointmentId}`;
  const first = String(a.name).split(" ")[0];
  const when = label(a.starts_at);
  const ch = a.email ? "email" : "sms";
  const remindAt = new Date(new Date(a.starts_at).getTime() - a.reminder_hours * 36e5);
  await tx`insert into fernhill.messages (ws, appointment_id, patient_id, channel, kind, body, send_at, status) values
    (${ws}, ${appointmentId}, ${a.patient_id}, ${ch}, 'confirmation', ${`Hi ${first}, you're booked for ${String(a.service).toLowerCase()} with ${String(a.clinician).split(" ")[0]} at Fernhill, ${when}. Reply C to confirm or call (503) 555-0150 to change it.`}, now(), 'sent'),
    (${ws}, ${appointmentId}, ${a.patient_id}, ${ch}, 'reminder', ${`Hi ${first}, a reminder of your ${String(a.service).toLowerCase()} at Fernhill, ${when}. Reply C to confirm or call (503) 555-0150 to change it.`}, ${remindAt}, ${remindAt.getTime() < Date.now() ? "sent" : "scheduled"})`;
}

export async function book(ws: string, a: { patientId: string; clinicianId: string; serviceId: string; startsAt: string; notes?: string }, bookedBy: string, channel: Channel = "front_desk") {
  return sql.begin(async (tx) => {
    const v = await checkSlot(tx as unknown as typeof sql, ws, a);
    const [row] = await tx`insert into fernhill.appointments (ws, patient_id, clinician_id, service_id, starts_at, ends_at, notes, booked_by, channel, price_usd)
      values (${ws}, ${v.patient.id}, ${v.clinician.id}, ${v.service.id}, ${v.startsAt}, ${v.endsAt}, ${a.notes ?? ""}, ${bookedBy}, ${channel}, ${v.service.price_usd}) returning id`;
    await queueMessages(tx as unknown as typeof sql, ws, Number(row.id));
    // Anyone booked this way comes off the waitlist for that service.
    await tx`update fernhill.waitlist set status = 'booked' where ws = ${ws} and patient_id = ${v.patient.id} and service_id = ${v.service.id} and status in ('waiting', 'offered')`;
    return { appointment_id: Number(row.id), patient: v.patient.name, clinician: v.clinician.name, service: v.service.name, when: label(v.startsAt), minutes: v.service.minutes, price: `$${v.service.price_usd}` };
  });
}

async function getBooked(tx: typeof sql, ws: string, id: number) {
  const [a] = await tx`select * from fernhill.appointments where ws = ${ws} and id = ${id}`;
  if (!a) throw new ClinicError(`No appointment ${id}.`);
  if (a.status === "cancelled") throw new ClinicError(`Appointment ${id} is already cancelled.`);
  if (a.status !== "booked") throw new ClinicError(`Appointment ${id} has already happened (${String(a.status).replace("_", " ")}).`);
  return a;
}

export async function reschedule(ws: string, id: number, startsAt: string, by: string) {
  return sql.begin(async (tx) => {
    const t = tx as unknown as typeof sql;
    const a = await getBooked(t, ws, id);
    const v = await checkSlot(t, ws, { patientId: a.patient_id, clinicianId: a.clinician_id, serviceId: a.service_id, startsAt, ignoreId: id });
    await tx`update fernhill.appointments set starts_at = ${v.startsAt}, ends_at = ${v.endsAt}, booked_by = ${by}, updated_at = now() where ws = ${ws} and id = ${id}`;
    await tx`update fernhill.messages set status = 'cancelled' where ws = ${ws} and appointment_id = ${id} and status = 'scheduled'`;
    await queueMessages(t, ws, id);
    return { appointment_id: id, from: label(a.starts_at), to: label(v.startsAt), patient: v.patient.name, clinician: v.clinician.name };
  });
}

export async function cancel(ws: string, id: number, reason: string, by: string) {
  return sql.begin(async (tx) => {
    const a = await getBooked(tx as unknown as typeof sql, ws, id);
    await tx`update fernhill.appointments set status = 'cancelled', cancel_reason = ${`${reason} (cancelled by ${by})`}, updated_at = now() where ws = ${ws} and id = ${id}`;
    await tx`update fernhill.messages set status = 'cancelled' where ws = ${ws} and appointment_id = ${id} and status = 'scheduled'`;
    const offered = await offerFreedSlot(tx as unknown as typeof sql, ws, a as never);
    return { appointment_id: id, cancelled: label(a.starts_at), reason, offered_to_waitlist: offered ?? undefined };
  });
}

/**
 * Waitlist fill: when a slot frees up, the first waiting patient it suits (same service, the clinician they asked
 * for or any, inside their dates, matching morning or afternoon) gets an offer. First come, first served.
 */
async function offerFreedSlot(tx: typeof sql, ws: string, a: { starts_at: Date; service_id: string; clinician_id: string }) {
  const [w] = await tx`select waitlist_offers from fernhill.workspaces where id = ${ws}`;
  if (!w?.waitlist_offers || new Date(a.starts_at).getTime() < Date.now() + 2 * 36e5) return null;
  const [hit] = await tx`select wl.*, p.name, p.email from fernhill.waitlist wl join fernhill.patients p on p.ws = wl.ws and p.id = wl.patient_id
    where wl.ws = ${ws} and wl.status = 'waiting' and wl.service_id = ${a.service_id}
      and (wl.clinician_id is null or wl.clinician_id = ${a.clinician_id})
      and (${a.starts_at}::timestamptz at time zone ${TZ})::date between wl.earliest and wl.latest
      and (wl.preferred = 'any' or (wl.preferred = 'mornings') = (extract(hour from ${a.starts_at}::timestamptz at time zone ${TZ}) < 12))
    order by wl.created_at limit 1`;
  if (!hit) return null;
  const [c] = await tx`select name from fernhill.clinicians where ws = ${ws} and id = ${a.clinician_id}`;
  const offer = `${label(a.starts_at)} with ${c.name}`;
  await tx`update fernhill.waitlist set status = 'offered', offer = ${offer} where ws = ${ws} and id = ${hit.id}`;
  await tx`insert into fernhill.messages (ws, patient_id, channel, kind, body, send_at, status) values (${ws}, ${hit.patient_id}, ${hit.email ? "email" : "sms"}, 'waitlist_offer',
    ${`Hi ${String(hit.name).split(" ")[0]}, a spot just opened at Fernhill: ${offer}. Reply YES to take it, or call (503) 555-0150.`}, now(), 'sent')`;
  return `${hit.name}, offered ${offer}`;
}

/** Front desk check-in and outcome. */
export async function setVisitStatus(ws: string, id: number, status: "booked" | "arrived" | "completed" | "no_show") {
  const [a] = await sql`update fernhill.appointments set status = ${status}, updated_at = now() where ws = ${ws} and id = ${id} and status <> 'cancelled' returning id`;
  if (!a) throw new ClinicError(`No active appointment ${id}.`);
}
