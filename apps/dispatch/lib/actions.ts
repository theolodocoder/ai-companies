"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sql } from "@ai/core/db";
import { workspaceId } from "@ai/core/workspace";

const OPERATOR = "Jordan Kim";

const Edit = z.object({ subject: z.string().trim().min(2).max(160), body: z.string().trim().min(10).max(2000) }).optional();

async function log(ws: string, kind: string, summary: string, data: unknown, emailId: string, runId: number | null) {
  await sql`insert into kestrel.audit_log (ws, actor, kind, summary, data, run_id, email_id)
    values (${ws}, ${OPERATOR}, ${kind}, ${summary}, ${sql.json(data as never)}, ${runId}, ${emailId})`;
}

/** Approves one proposed action and carries it out. The status check makes a double click run it only once. */
export async function approve(actionId: number, edit?: { subject: string; body: string }) {
  const ws = await workspaceId();
  const e = Edit.parse(edit);
  await sql.begin(async (tx) => {
    const [a] = await tx`update kestrel.actions set status = 'approved', decided_at = now(), decided_by = ${OPERATOR}
      where ws = ${ws} and id = ${actionId} and status = 'pending' returning *`;
    if (!a) return;
    if (a.kind === "send_reply") {
      const p = { ...a.payload, ...(e ?? {}) };
      await tx`insert into kestrel.sent (ws, email_id, to_email, subject, body) values (${ws}, ${a.email_id}, ${p.to}, ${p.subject}, ${p.body})`;
      await tx`update kestrel.emails set status = 'replied' where ws = ${ws} and id = ${a.email_id}`;
      const edited = !!e && (e.body !== a.payload.body || e.subject !== a.payload.subject);
      await tx`insert into kestrel.audit_log (ws, actor, kind, summary, data, run_id, email_id) values
        (${ws}, ${OPERATOR}, 'approved', ${`Approved reply to ${p.to}${edited ? " (edited)" : ""}`}, ${sql.json({ actionId, edited })}, ${a.run_id}, ${a.email_id}),
        (${ws}, 'system', 'executed', ${`Sent "${p.subject}"`}, ${sql.json({ to: p.to, subject: p.subject, body: p.body })}, ${a.run_id}, ${a.email_id})`;
    } else {
      const { pro, changes } = a.payload as { pro: string; changes: Record<string, { from: string | null; to: string }> };
      const [before] = await tx`select delivery_window, delivery_contact, notes from kestrel.shipments where ws = ${ws} and pro = ${pro} for update`;
      const stamp = new Date().toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });
      await tx`update kestrel.shipments set
          delivery_window = coalesce(${changes.delivery_window?.to ?? null}, delivery_window),
          delivery_contact = coalesce(${changes.delivery_contact?.to ?? null}, delivery_contact),
          notes = case when ${changes.note?.to ?? null}::text is null then notes
                       else trim(both E'\n' from notes || E'\n' || ${`${stamp}: ${changes.note?.to ?? ""}`}) end,
          updated_at = now()
        where ws = ${ws} and pro = ${pro}`;
      await tx`insert into kestrel.audit_log (ws, actor, kind, summary, data, run_id, email_id) values
        (${ws}, ${OPERATOR}, 'approved', ${`Approved update to ${pro}`}, ${sql.json({ actionId })}, ${a.run_id}, ${a.email_id}),
        (${ws}, 'system', 'executed', ${`Updated ${pro}: ${Object.keys(changes).join(", ").replace(/_/g, " ")}`}, ${sql.json({ pro, before, changes })}, ${a.run_id}, ${a.email_id})`;
    }
  });
  revalidatePath("/");
}

export async function reject(actionId: number) {
  const ws = await workspaceId();
  const [a] = await sql`update kestrel.actions set status = 'rejected', decided_at = now(), decided_by = ${OPERATOR}
    where ws = ${ws} and id = ${actionId} and status = 'pending' returning *`;
  if (a) {
    await log(ws, "rejected", a.kind === "send_reply" ? "Rejected the drafted reply" : `Rejected update to ${a.payload.pro}`, { actionId }, a.email_id, Number(a.run_id));
    const [{ n }] = await sql`select count(*)::int as n from kestrel.actions where ws = ${ws} and email_id = ${a.email_id} and status = 'pending'`;
    if (!n) await sql`update kestrel.emails set status = 'new' where ws = ${ws} and id = ${a.email_id} and status = 'needs_approval'`;
  }
  revalidatePath("/");
}

/** Puts this visitor's sample data back to the start. */
export async function resetWorkspace() {
  const ws = await workspaceId();
  await sql`delete from kestrel.workspaces where id = ${ws}`;
  await sql`select kestrel.ensure_workspace(${ws})`;
  revalidatePath("/");
}
