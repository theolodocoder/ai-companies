"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sql } from "@ai/core/db";
import * as clinic from "./clinic";
import { STAFF, ws } from "./session";

const done = () => revalidatePath("/", "layout");
const err = (e: unknown) => ({ error: e instanceof clinic.ClinicError ? e.message : "Something went wrong. Try again." });

const NewPatient = z.object({ name: z.string().trim().min(3).max(80), dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), phone: z.string().trim().regex(/^[\d\s()+.-]{7,20}$/), email: z.union([z.email(), z.literal("")]) });
const Booking = z.object({ service: z.string().min(2), clinician: z.string().min(2), starts_at: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/), notes: z.string().max(300) });

/** Front desk booking: an existing patient or a new one, any open slot. */
export async function bookFromDesk(_: unknown, form: FormData) {
  const w = await ws();
  const b = Booking.safeParse({ service: form.get("service"), clinician: form.get("clinician"), starts_at: form.get("starts_at"), notes: form.get("notes") ?? "" });
  if (!b.success) return { error: "Pick a service, a clinician and an open time." };
  let patientId = String(form.get("patient_id") ?? "");
  let id: number;
  try {
    if (patientId === "new") {
      const p = NewPatient.safeParse({ name: form.get("name"), dob: form.get("dob"), phone: form.get("phone"), email: form.get("email") ?? "" });
      if (!p.success) return { error: "New patients need a name, date of birth and phone number." };
      patientId = (await clinic.createPatient(w, { ...p.data, email: p.data.email || undefined })).id;
    }
    const r = await clinic.book(w, { patientId, clinicianId: b.data.clinician, serviceId: b.data.service, startsAt: b.data.starts_at, notes: b.data.notes }, "Front desk", "front_desk");
    id = r.appointment_id;
  } catch (e) {
    return err(e);
  }
  done();
  redirect(`/schedule?date=${b.data.starts_at.slice(0, 10)}&a=${id}`);
}

/** Online booking from the public page. Finds the patient by name and date of birth, or registers them. */
export async function bookOnline(_: unknown, form: FormData) {
  const w = await ws();
  const b = Booking.safeParse({ service: form.get("service"), clinician: form.get("clinician"), starts_at: form.get("starts_at"), notes: form.get("notes") ?? "" });
  const p = NewPatient.safeParse({ name: form.get("name"), dob: form.get("dob"), phone: form.get("phone"), email: form.get("email") ?? "" });
  if (!b.success) return { error: "Pick a time first." };
  if (!p.success) return { error: "Add your full name, date of birth and a phone number." };
  try {
    const [existing] = await sql`select id from fernhill.patients where ws = ${w} and lower(name) = lower(${p.data.name}) and dob = ${p.data.dob}::date`;
    const patientId = existing?.id ?? (await clinic.createPatient(w, { ...p.data, email: p.data.email || undefined })).id;
    const r = await clinic.book(w, { patientId, clinicianId: b.data.clinician, serviceId: b.data.service, startsAt: b.data.starts_at, notes: b.data.notes }, "Online booking", "online");
    done();
    return { ok: `You're booked: ${r.service} with ${r.clinician}, ${r.when}. We've sent a confirmation.` };
  } catch (e) {
    return err(e);
  }
}

export async function visitStatus(id: number, status: "booked" | "arrived" | "completed" | "no_show") {
  await clinic.setVisitStatus(await ws(), id, status);
  done();
}

export async function cancelVisit(id: number, reason: string) {
  try {
    const r = await clinic.cancel(await ws(), id, z.string().trim().min(3).max(200).parse(reason), STAFF.name);
    done();
    return { ok: r.offered_to_waitlist ? `Cancelled. Offered the slot to ${r.offered_to_waitlist}.` : "Cancelled. Nobody on the waitlist fits this slot." };
  } catch (e) {
    return err(e);
  }
}

export async function rescheduleVisit(id: number, startsAt: string) {
  try {
    await clinic.reschedule(await ws(), id, startsAt, STAFF.name);
  } catch (e) {
    return err(e);
  }
  done();
  redirect(`/schedule?date=${startsAt.slice(0, 10)}&a=${id}`);
}

export async function savePatientNotes(id: string, notes: string) {
  await sql`update fernhill.patients set notes = ${notes.slice(0, 1000)} where ws = ${await ws()} and id = ${id}`;
  done();
}

const Wait = z.object({ patient_id: z.string().regex(/^P-\d{3}$/), service_id: z.string().min(2), clinician_id: z.string(), earliest: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), latest: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), preferred: z.enum(["any", "mornings", "afternoons"]), notes: z.string().max(200) });

export async function addToWaitlist(_: unknown, form: FormData) {
  const p = Wait.safeParse(Object.fromEntries(form));
  if (!p.success || p.data.latest < p.data.earliest) return { error: "Pick a patient, a service and a date range." };
  const w = await ws();
  await sql`insert into fernhill.waitlist (ws, id, patient_id, service_id, clinician_id, earliest, latest, preferred, notes)
    select ${w}, coalesce(max(id), 0) + 1, ${p.data.patient_id}, ${p.data.service_id}, ${p.data.clinician_id || null}, ${p.data.earliest}, ${p.data.latest}, ${p.data.preferred}, ${p.data.notes} from fernhill.waitlist where ws = ${w}`;
  done();
  return { ok: "Added to the waitlist." };
}

export async function setWaitlist(id: number, status: "waiting" | "removed") {
  await sql`update fernhill.waitlist set status = ${status}, offer = case when ${status} = 'waiting' then null else offer end where ws = ${await ws()} and id = ${id}`;
  done();
}

export async function savePermissions(perms: { read: boolean; book: boolean; cancel: boolean }) {
  const p = z.object({ read: z.boolean(), book: z.boolean(), cancel: z.boolean() }).parse(perms);
  await sql`update fernhill.workspaces set mcp_permissions = ${sql.json(p)} where id = ${await ws()}`;
  done();
}

export async function saveClinicSettings(_: unknown, form: FormData) {
  const p = z.object({ reminder_hours: z.coerce.number().int().min(2).max(72), waitlist_offers: z.boolean() }).safeParse({ reminder_hours: form.get("reminder_hours"), waitlist_offers: form.get("waitlist_offers") === "on" });
  if (!p.success) return { error: "Reminders can go 2 to 72 hours before a visit." };
  await sql`update fernhill.workspaces set reminder_hours = ${p.data.reminder_hours}, waitlist_offers = ${p.data.waitlist_offers} where id = ${await ws()}`;
  done();
  return { ok: "Saved." };
}

export async function resetWorkspace() {
  const w = await ws();
  await sql`delete from fernhill.workspaces where id = ${w}`;
  await sql`select fernhill.ensure_workspace(${w})`;
  done();
}

/** Open times for the booking screens. Same rules as the MCP tool. */
export async function getSlots(date: string, service: string, clinician: string) {
  try {
    const r = await clinic.availability(await ws(), date, service, clinician || undefined);
    return { slots: r.flatMap((c) => c.open_times.map((t) => ({ clinician: c.clinician_id, name: c.clinician, time: t }))) };
  } catch (e) {
    return { error: e instanceof clinic.ClinicError ? e.message : "Couldn't load open times." };
  }
}
