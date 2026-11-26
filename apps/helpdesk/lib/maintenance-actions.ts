"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { sql } from "@ai/core/db";
import { BusyError } from "@ai/core/gemini";
import { spend } from "@ai/core/limit";
import { PERSONA, role, ws } from "./session";
import { triage, RESPONSE_HOURS, TRADE_LABEL } from "./triage";

// Safety net from the Maintenance Policy, section 2: flag likely emergencies even when AI triage is unavailable.
const EMERGENCY_WORDS = /\b(leak\w*|flood\w*|water (is )?(coming|pouring|dripping)|burst|gas|smell of gas|smoke|fire|spark\w*|sewage|sewer backup|no (heat|water|power|electricity)|power (is )?out|lock(ed)? (is )?broken|can'?t lock)\b/i;

const New = z.object({
  title: z.string().trim().min(4, "Add a short title").max(80),
  description: z.string().trim().min(10, "Describe the problem in a sentence or two").max(1500),
  location: z.string().trim().max(60),
  entry_ok: z.boolean(),
});

/** Runs AI triage and stores it. Busy or failed triage leaves the request in the queue for staff to sort by hand. */
async function applyTriage(w: string, id: number, title: string, description: string) {
  try {
    await spend({ app: "larkspur", perVisitor: 15, windowMinutes: 10, perDay: Number(process.env.DAILY_QUESTIONS ?? 400) });
    const t = await triage(w, title, description);
    await sql`update larkspur.maintenance set category = ${t.category}, urgency = ${t.urgency}, triage = ${sql.json(t as never)}, triage_source = 'ai',
        respond_by = created_at + make_interval(hours => ${RESPONSE_HOURS[t.urgency]}), updated_at = now() where ws = ${w} and id = ${id}`;
    await sql`insert into larkspur.maintenance_notes (ws, request_id, actor, body, internal) values
      (${w}, ${id}, 'AI triage', ${`Marked ${t.urgency}, ${t.category.replace("_", " ")}. Suggested: ${TRADE_LABEL[t.trade]}. ${t.reason}`}, true),
      (${w}, ${id}, 'Larkspur Row Maintenance', ${t.resident_reply}, false)`;
    return true;
  } catch (e) {
    if (!(e instanceof BusyError)) console.error("triage failed", e);
    await sql`update larkspur.maintenance set respond_by = created_at + case urgency when 'emergency' then interval '4 hours' else interval '24 hours' end
      where ws = ${w} and id = ${id} and respond_by is null`;
    return false;
  }
}

export async function createRequest(_: unknown, form: FormData) {
  const p = New.safeParse({ title: form.get("title"), description: form.get("description"), location: form.get("location") ?? "", entry_ok: form.get("entry_ok") === "on" });
  if (!p.success) return { error: p.error.issues[0].message };
  const w = await ws();
  const [{ n }] = await sql`select count(*)::int as n from larkspur.maintenance where ws = ${w} and created_at > now() - interval '1 day'`;
  if (n >= 30) return { error: "This sandbox has had a lot of requests today. Try again tomorrow." };
  const description = p.data.location ? `${p.data.description}\nWhere: ${p.data.location}` : p.data.description;
  const likely = EMERGENCY_WORDS.test(`${p.data.title} ${p.data.description}`) ? "emergency" : "routine";
  const [row] = await sql`insert into larkspur.maintenance (ws, number, unit_id, resident_id, title, description, entry_ok, urgency)
    select ${w}, coalesce(max(number), 4800) + 1, '4C', 'R-MAYA', ${p.data.title}, ${description}, ${p.data.entry_ok}, ${likely} from larkspur.maintenance where ws = ${w}
    returning id, number`;
  await applyTriage(w, Number(row.id), p.data.title, description);
  revalidatePath("/", "layout");
  redirect(`/resident/maintenance/${row.number}`);
}

export async function retriage(number: number) {
  const w = await ws();
  const [m] = await sql`select id, title, description from larkspur.maintenance where ws = ${w} and number = ${number}`;
  if (!m) return;
  const ok = await applyTriage(w, Number(m.id), m.title, m.description);
  revalidatePath("/", "layout");
  return ok ? null : "Triage is busy right now. Try again in a minute, or set the details by hand.";
}

const Update = z.object({
  status: z.enum(["new", "scheduled", "in_progress", "waiting_parts", "done", "cancelled"]),
  urgency: z.enum(["emergency", "urgent", "routine"]),
  category: z.enum(["plumbing", "electrical", "heating_cooling", "appliance", "pest", "locks_access", "structural", "other"]),
  assigned_to: z.string().trim().max(60),
  visit_window: z.string().trim().max(60),
  note: z.string().trim().max(1000),
  internal: z.boolean(),
});

export async function updateRequest(number: number, _: unknown, form: FormData) {
  if ((await role()) !== "manager") return { error: "Only staff can update requests." };
  const p = Update.safeParse({ ...Object.fromEntries(form), internal: form.get("internal") === "on" });
  if (!p.success) return { error: "Check the fields and try again." };
  const w = await ws();
  const [before] = await sql`select * from larkspur.maintenance where ws = ${w} and number = ${number}`;
  if (!before) return { error: "Request not found." };
  const d = p.data;
  await sql`update larkspur.maintenance set status = ${d.status}, urgency = ${d.urgency}, category = ${d.category},
      assigned_to = ${d.assigned_to || null}, visit_window = ${d.visit_window || null},
      respond_by = case when urgency <> ${d.urgency} then created_at + make_interval(hours => ${RESPONSE_HOURS[d.urgency]}) else respond_by end,
      updated_at = now() where ws = ${w} and id = ${before.id}`;
  const changes = [
    before.status !== d.status && `Status: ${d.status.replace("_", " ")}`,
    before.urgency !== d.urgency && `Urgency: ${d.urgency}`,
    (before.visit_window ?? "") !== d.visit_window && d.visit_window && `Visit: ${d.visit_window}`,
    (before.assigned_to ?? "") !== d.assigned_to && d.assigned_to && `Assigned to ${d.assigned_to}`,
  ].filter(Boolean);
  const name = PERSONA.manager.name;
  if (changes.length) await sql`insert into larkspur.maintenance_notes (ws, request_id, actor, body, internal) values (${w}, ${before.id}, ${name}, ${changes.join(". ") + "."}, ${!(before.status !== d.status || d.visit_window)})`;
  if (d.note) await sql`insert into larkspur.maintenance_notes (ws, request_id, actor, body, internal) values (${w}, ${before.id}, ${name}, ${d.note}, ${d.internal})`;
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}
