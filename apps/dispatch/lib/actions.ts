"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sql } from "@ai/core/db";
import { executeAction, OPERATOR } from "./execute";
import { receive } from "./inbound";
import { PERSONA, PORTAL_CUSTOMER, role, ws, type Role } from "./session";

const done = () => revalidatePath("/", "layout");
async function opsOnly() {
  if ((await role()) !== "ops") throw new Error("Only ops staff can do this.");
}
async function log(w: string, kind: string, summary: string, data: unknown = {}, conversationId: number | null = null) {
  await sql`insert into kestrel.audit_log (ws, actor, kind, summary, data, conversation_id) values (${w}, ${OPERATOR}, ${kind}, ${summary}, ${sql.json(data as never)}, ${conversationId})`;
}

export async function switchRole(r: Role) {
  (await cookies()).set("role", r, { path: "/", sameSite: "lax", httpOnly: true, maxAge: 60 * 60 * 24 * 7 });
  redirect(PERSONA[r].home);
}

// ---------- approvals ----------

/** Approves one proposed action and carries it out. The status check makes a double click run it only once. */
export async function approve(actionId: number, edit?: { body: string }) {
  await opsOnly();
  const w = await ws();
  const body = edit ? z.string().trim().min(10).max(2500).parse(edit.body) : undefined;
  await sql.begin(async (tx) => {
    const [a] = await tx`select * from kestrel.actions where ws = ${w} and id = ${actionId} and status = 'pending' for update`;
    if (a) await executeAction(tx as never, w, a as never, OPERATOR, body ? { body } : undefined);
  });
  done();
}

export async function reject(actionId: number) {
  await opsOnly();
  const w = await ws();
  const [a] = await sql`update kestrel.actions set status = 'rejected', decided_at = now(), decided_by = ${OPERATOR} where ws = ${w} and id = ${actionId} and status = 'pending' returning *`;
  if (a) {
    await log(w, "rejected", a.kind === "send_reply" ? "Rejected the drafted reply" : `Rejected ${a.kind.replace("_", " ")}`, { actionId }, Number(a.conversation_id));
    const [{ n }] = await sql`select count(*)::int as n from kestrel.actions where ws = ${w} and conversation_id = ${a.conversation_id} and status = 'pending'`;
    if (!n) await sql`update kestrel.conversations set status = 'open' where ws = ${w} and id = ${a.conversation_id} and status = 'needs_approval'`;
  }
  done();
}

// ---------- conversations ----------

export async function reply(conversationId: number, _: unknown, form: FormData) {
  await opsOnly();
  const p = z.object({ body: z.string().trim().min(2).max(4000), note: z.boolean() }).safeParse({ body: form.get("body"), note: form.get("note") === "on" });
  if (!p.success) return { error: "Write a message first." };
  const w = await ws();
  const [c] = await sql`select from_email from kestrel.conversations where ws = ${w} and id = ${conversationId}`;
  if (!c) return { error: "Conversation not found." };
  await sql`insert into kestrel.messages (ws, conversation_id, direction, author, body) values (${w}, ${conversationId}, ${p.data.note ? "note" : "out"}, ${OPERATOR}, ${p.data.body})`;
  if (!p.data.note) {
    await sql`update kestrel.actions set status = 'rejected', decided_at = now(), decided_by = ${`${OPERATOR} (replied by hand)`} where ws = ${w} and conversation_id = ${conversationId} and kind = 'send_reply' and status = 'pending'`;
    await sql`update kestrel.conversations set last_at = now(), assigned_to = coalesce(assigned_to, ${OPERATOR}),
        status = case when exists (select 1 from kestrel.actions where ws = ${w} and conversation_id = ${conversationId} and status = 'pending') then 'needs_approval' else 'done' end
      where ws = ${w} and id = ${conversationId}`;
  }
  await log(w, p.data.note ? "note" : "replied", p.data.note ? "Added an internal note" : `Replied by hand to ${c.from_email}`, {}, conversationId);
  done();
  return { ok: true };
}

export async function setConversation(conversationId: number, change: { status?: "open" | "done"; assign?: boolean }) {
  await opsOnly();
  const w = await ws();
  if (change.status) await sql`update kestrel.conversations set status = ${change.status} where ws = ${w} and id = ${conversationId}`;
  if (change.assign !== undefined) await sql`update kestrel.conversations set assigned_to = ${change.assign ? OPERATOR : null} where ws = ${w} and id = ${conversationId}`;
  await log(w, change.status ? (change.status === "done" ? "closed" : "reopened") : "assigned", change.status ? (change.status === "done" ? "Closed the conversation" : "Reopened the conversation") : change.assign ? "Assigned to Jordan Kim" : "Unassigned", {}, conversationId);
  done();
}

// ---------- inbound (test inbox and customer portal) ----------

const Inbound = z.object({ from_name: z.string().trim().min(2).max(80), from_email: z.email().max(120), subject: z.string().trim().min(3).max(140), body: z.string().trim().min(10).max(3000) });

export async function simulateEmail(_: unknown, form: FormData) {
  await opsOnly();
  const p = Inbound.safeParse(Object.fromEntries(form));
  if (!p.success) return { error: "Fill in a name, a valid email, a subject and a message of at least 10 characters." };
  const w = await ws();
  const [{ n }] = await sql`select count(*)::int as n from kestrel.conversations where ws = ${w} and created_at > now() - interval '1 day'`;
  if (n >= 40) return { error: "This sandbox has had a lot of email today. Try again tomorrow." };
  const id = await receive(w, { ...p.data, channel: "email" });
  redirect(`/inbox?c=${id}`);
}

export async function portalRequest(_: unknown, form: FormData) {
  const p = z.object({ subject: z.string().trim().min(3).max(140), body: z.string().trim().min(10).max(3000) }).safeParse(Object.fromEntries(form));
  if (!p.success) return { error: "Add a subject and a message of at least 10 characters." };
  const w = await ws();
  const [{ n }] = await sql`select count(*)::int as n from kestrel.conversations where ws = ${w} and created_at > now() - interval '1 day'`;
  if (n >= 40) return { error: "Too many requests today. Please call us at (614) 555-0100." };
  await receive(w, { from_email: PORTAL_CUSTOMER.email, from_name: PORTAL_CUSTOMER.name, subject: p.data.subject, body: p.data.body, channel: "portal" });
  redirect("/portal/requests");
}

// ---------- loads, claims, quotes ----------

const EventIn = z.object({ kind: z.enum(["transit", "delay", "exception", "delivered", "note"]), location: z.string().trim().min(2).max(80), detail: z.string().trim().min(3).max(300), eta: z.string().optional(), signed_by: z.string().max(60).optional() });

export async function addEvent(pro: string, _: unknown, form: FormData) {
  await opsOnly();
  const p = EventIn.safeParse(Object.fromEntries(form));
  if (!p.success) return { error: "Add a location and a short description." };
  const w = await ws();
  const status = { transit: "in_transit", delay: "delayed", exception: "exception", delivered: "delivered", note: null }[p.data.kind];
  await sql.begin(async (tx) => {
    await tx`insert into kestrel.events (ws, pro, at, location, kind, detail) values (${w}, ${pro}, now(), ${p.data.location}, ${p.data.kind}, ${p.data.detail})`;
    await tx`update kestrel.shipments set status = coalesce(${status}, status),
        eta = coalesce(${p.data.eta ? new Date(p.data.eta) : null}::timestamptz, eta),
        delivered_at = case when ${p.data.kind} = 'delivered' then now() else delivered_at end,
        pod_signed_by = case when ${p.data.kind} = 'delivered' then ${p.data.signed_by || "Consignee"} else pod_signed_by end,
        updated_at = now() where ws = ${w} and pro = ${pro}`;
  });
  await log(w, "tracking", `${pro}: ${p.data.detail}`, p.data);
  done();
  return { ok: "Added." };
}

export async function setClaimStatus(number: number, status: "open" | "investigating" | "approved" | "denied" | "paid") {
  await opsOnly();
  const w = await ws();
  await sql`update kestrel.claims set status = ${status}, updated_at = now() where ws = ${w} and number = ${number}`;
  await log(w, "claim", `Claim ${number} marked ${status}`);
  done();
}

export async function setQuoteStatus(number: number, status: "sent" | "won" | "lost") {
  await opsOnly();
  const w = await ws();
  await sql`update kestrel.quotes set status = ${status} where ws = ${w} and number = ${number}`;
  await log(w, "quote", `Quote ${number} marked ${status}`);
  done();
}

// ---------- settings ----------

const Settings = z.object({
  reply_target_minutes: z.coerce.number().int().min(5).max(1440),
  auto_draft: z.boolean(),
  autonomy: z.object({ send_reply: z.enum(["ask", "auto"]), update_shipment: z.enum(["ask", "auto"]), open_claim: z.enum(["ask", "auto"]), send_quote: z.enum(["ask", "auto"]) }),
});

export async function saveSettings(_: unknown, form: FormData) {
  await opsOnly();
  const f = Object.fromEntries(form);
  const p = Settings.safeParse({
    reply_target_minutes: f.reply_target_minutes, auto_draft: f.auto_draft === "on",
    autonomy: { send_reply: f.send_reply, update_shipment: f.update_shipment, open_claim: f.open_claim, send_quote: f.send_quote },
  });
  if (!p.success) return { error: "Check the settings and try again." };
  const w = await ws();
  await sql`update kestrel.workspaces set reply_target_minutes = ${p.data.reply_target_minutes}, auto_draft = ${p.data.auto_draft}, autonomy = ${sql.json(p.data.autonomy)} where id = ${w}`;
  await log(w, "settings", "Changed agent settings", p.data);
  done();
  return { ok: "Saved." };
}

export async function savePolicy(topic: string, _: unknown, form: FormData) {
  await opsOnly();
  const body = z.string().trim().min(20).max(2000).safeParse(form.get("body"));
  if (!body.success) return { error: "Policies need 20 to 2,000 characters." };
  const w = await ws();
  await sql`update kestrel.policies set body = ${body.data}, updated_at = now() where ws = ${w} and topic = ${topic}`;
  await log(w, "policy", `Edited the ${topic.replace(/_/g, " ")} policy`);
  done();
  return { ok: "Saved. The agent uses it from the next run." };
}

export async function resetWorkspace() {
  const w = await ws();
  await sql`delete from kestrel.workspaces where id = ${w}`;
  await sql`select kestrel.ensure_workspace(${w})`;
  done();
}
