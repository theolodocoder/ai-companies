"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sql } from "@ai/core/db";
import { CATEGORIES, Extracted, type FieldKey } from "./schema.ts";
import { finalize, vendorKey } from "./process.ts";
import { matchTransactions } from "./matching.ts";
import { PERSONA, role, ws, type Role } from "./session.ts";

const BOOKKEEPER = PERSONA.firm.name;
const done = () => revalidatePath("/", "layout");
async function firmOnly() {
  if ((await role()) !== "firm") throw new Error("Only the firm can do this.");
}
async function log(w: string, kind: string, summary: string, client: string | null, doc: number | null = null, data: unknown = {}) {
  await sql`insert into tallyhouse.audit_log (ws, actor, kind, summary, data, client_id, document_id) values (${w}, ${BOOKKEEPER}, ${kind}, ${summary}, ${sql.json(data as never)}, ${client}, ${doc})`;
}

export async function switchRole(r: Role) {
  (await cookies()).set("role", r, { path: "/", sameSite: "lax", httpOnly: true, maxAge: 60 * 60 * 24 * 7 });
  redirect(PERSONA[r].home);
}

/** Saves a reviewer's corrections and re-runs every check. Edited fields count as confirmed. */
export async function saveReview(id: number, input: unknown, approve: boolean) {
  await firmOnly();
  const w = await ws();
  const data = Extracted.parse(input);
  const [doc] = await sql`select client_id, data, confidence, edited_fields from tallyhouse.documents where ws = ${w} and id = ${id}`;
  if (!doc) throw new Error("not found");
  const edited = new Set<string>(doc.edited_fields);
  for (const k of Object.keys(data) as FieldKey[]) if (JSON.stringify(data[k]) !== JSON.stringify(doc.data?.[k])) edited.add(k);
  const conf = { ...(doc.confidence ?? {}) };
  for (const k of edited) conf[k as FieldKey] = 1;
  const f = await finalize(w, doc.client_id, id, data, conf);
  const status = approve ? "approved" : "needs_review";
  await sql`update tallyhouse.documents set data = ${sql.json(f.data)}, confidence = ${sql.json(f.confidence)}, issues = ${sql.json(f.issues)},
      edited_fields = ${[...edited]}, duplicate_of = ${f.duplicateOf}, rule_applied = ${f.ruleApplied}, status = ${status},
      approved_at = ${approve ? sql`now()` : null}, approved_by = ${approve ? (f.issues.length ? `${BOOKKEEPER} (with ${f.issues.length} open issue${f.issues.length > 1 ? "s" : ""})` : BOOKKEEPER) : null}
    where ws = ${w} and id = ${id}`;
  await log(w, approve ? "approved" : "edited", `${approve ? "Approved" : "Saved changes to"} document ${id}${edited.size ? ` (edited ${[...edited].join(", ").replace(/_/g, " ")})` : ""}`, doc.client_id, id);
  if (approve) await matchTransactions(w, doc.client_id);
  done();
}

export async function reopen(id: number) {
  await firmOnly();
  const w = await ws();
  const [d] = await sql`update tallyhouse.documents set status = 'needs_review', approved_at = null, approved_by = null where ws = ${w} and id = ${id} and status = 'approved' returning client_id`;
  if (d) {
    await sql`update tallyhouse.transactions set document_id = null, status = 'unmatched' where ws = ${w} and document_id = ${id}`;
    await log(w, "reopened", `Reopened document ${id}`, d.client_id, id);
  }
  done();
}

export async function discardDocument(id: number) {
  await firmOnly();
  const w = await ws();
  const [d] = await sql`select client_id, status from tallyhouse.documents where ws = ${w} and id = ${id}`;
  if (!d || d.status === "exported") return;
  await sql`update tallyhouse.transactions set document_id = null, status = 'unmatched' where ws = ${w} and document_id = ${id}`;
  await sql`delete from tallyhouse.documents where ws = ${w} and id = ${id}`;
  await log(w, "discarded", `Discarded document ${id}`, d.client_id, id);
  done();
}

// ---------- vendor rules ----------

const Rule = z.object({ client: z.string().max(10), vendor: z.string().trim().min(2).max(80), category: z.enum(CATEGORIES), auto: z.boolean() });

export async function saveRule(input: { client: string; vendor: string; category: string; auto: boolean }) {
  await firmOnly();
  const p = Rule.parse(input);
  const w = await ws();
  await sql`insert into tallyhouse.vendors (ws, client_id, key, name, category, auto_approve) values (${w}, ${p.client}, ${vendorKey(p.vendor)}, ${p.vendor}, ${p.category}, ${p.auto})
    on conflict (ws, client_id, key) do update set category = excluded.category, auto_approve = excluded.auto_approve`;
  await log(w, "rule", `Rule: ${p.vendor} goes to ${p.category}${p.auto ? ", approve when clean" : ""}`, p.client);
  done();
}

export async function deleteRule(client: string, key: string) {
  await firmOnly();
  const w = await ws();
  await sql`delete from tallyhouse.vendors where ws = ${w} and client_id = ${client} and key = ${key}`;
  await log(w, "rule", `Removed the rule for ${key}`, client);
  done();
}

// ---------- bank feed ----------

export async function requestReceipt(client: string, txId: number, message: string) {
  await firmOnly();
  const msg = z.string().trim().min(5).max(500).parse(message);
  const w = await ws();
  await sql`insert into tallyhouse.receipt_requests (ws, id, client_id, transaction_id, message) select ${w}, coalesce(max(id), 0) + 1, ${client}, ${txId}, ${msg} from tallyhouse.receipt_requests where ws = ${w}`;
  await sql`update tallyhouse.transactions set status = 'requested' where ws = ${w} and id = ${txId} and status = 'unmatched'`;
  await log(w, "requested", `Asked the client for a receipt (transaction ${txId})`, client);
  done();
}

export async function setTransaction(client: string, txId: number, status: "ignored" | "unmatched") {
  await firmOnly();
  const w = await ws();
  await sql`update tallyhouse.transactions set status = ${status}, document_id = null where ws = ${w} and id = ${txId} and status <> 'matched'`;
  if (status === "ignored") await sql`update tallyhouse.receipt_requests set status = 'done', done_at = now() where ws = ${w} and transaction_id = ${txId} and status = 'open'`;
  await log(w, "transaction", `${status === "ignored" ? "Marked as not needing a receipt" : "Reopened"}: transaction ${txId}`, client);
  done();
}

export async function matchNow(client: string) {
  await firmOnly();
  const n = await matchTransactions(await ws(), client);
  done();
  return n;
}

// ---------- settings ----------

export async function saveSettings(_: unknown, form: FormData) {
  await firmOnly();
  const p = z.object({ min_confidence: z.coerce.number().min(0.5).max(0.99), auto_approve: z.boolean() }).safeParse({ min_confidence: Number(form.get("min_confidence")) / 100, auto_approve: form.get("auto_approve") === "on" });
  if (!p.success) return { error: "Confidence must be between 50% and 99%." };
  const w = await ws();
  await sql`update tallyhouse.workspaces set min_confidence = ${p.data.min_confidence}, auto_approve = ${p.data.auto_approve} where id = ${w}`;
  await log(w, "settings", `Review threshold ${Math.round(p.data.min_confidence * 100)}%, auto-approve ${p.data.auto_approve ? "on" : "off"}`, null);
  done();
  return { ok: "Saved." };
}

export async function resetWorkspace() {
  const w = await ws();
  await sql`delete from tallyhouse.workspaces where id = ${w}`;
  await sql`select tallyhouse.ensure_workspace(${w})`;
  done();
}
