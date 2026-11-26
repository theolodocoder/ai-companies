import { sql } from "@ai/core/db";
import { BusyError } from "@ai/core/gemini";
import { extract } from "./extract.ts";
import { matchTransactions } from "./matching.ts";
import { validate, type Extracted, type FieldKey, type Issue } from "./schema.ts";

export const vendorKey = (name: string) =>
  name.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, " ").replace(/\b(inc|llc|ltd|co|gmbh|corp|company)\b/g, "").replace(/\s+/g, " ").trim();

/** A bill already in the books with the same vendor and number, or the same vendor, date and total. */
export async function duplicateOf(ws: string, client: string, docId: number, d: Extracted) {
  if (!d.vendor_name) return null;
  const [hit] = await sql`select id, data->>'invoice_number' as number, data->>'invoice_date' as date, (data->>'total')::numeric as total, status from tallyhouse.documents
    where ws = ${ws} and client_id = ${client} and id <> ${docId} and status in ('needs_review', 'approved', 'exported') and data is not null and duplicate_of is null
      and lower(data->>'vendor_name') = lower(${d.vendor_name})
      and ((${d.invoice_number ?? null}::text is not null and data->>'invoice_number' = ${d.invoice_number ?? null})
        or (data->>'invoice_date' = ${d.invoice_date ?? null} and (data->>'total')::numeric = ${d.total ?? null}::numeric))
    order by id limit 1`;
  return hit ?? null;
}

/** Vendor rules, the duplicate check and the business rules, then the status. Runs after extraction and after every edit. */
export async function finalize(ws: string, client: string, docId: number, data: Extracted, confidence: Partial<Record<FieldKey, number>>) {
  const [rule] = data.vendor_name ? await sql`select * from tallyhouse.vendors where ws = ${ws} and client_id = ${client} and key = ${vendorKey(data.vendor_name)}` : [];
  let ruleApplied: string | null = null;
  if (rule?.category && data.category !== rule.category) {
    data = { ...data, category: rule.category };
    ruleApplied = `Category set to ${rule.category} by the rule for ${rule.name}`;
  }
  if (rule?.category) confidence = { ...confidence, category: 1 };
  const [w] = await sql`select auto_approve, min_confidence from tallyhouse.workspaces where id = ${ws}`;
  const issues: Issue[] = validate(data, confidence, new Date(), Number(w.min_confidence));
  const dup = await duplicateOf(ws, client, docId, data);
  if (dup)
    issues.unshift({
      field: "invoice_number",
      kind: "duplicate",
      message: `Possible duplicate of document ${dup.id} (${dup.number ?? "no number"}, ${dup.date}, $${Number(dup.total).toFixed(2)}, ${dup.status === "exported" ? "already exported" : dup.status === "approved" ? "already approved" : "in review"})`,
    });
  const clean = issues.length === 0 && (w.auto_approve || rule?.auto_approve);
  return { data, confidence, issues, duplicateOf: dup ? Number(dup.id) : null, ruleApplied, status: clean ? ("approved" as const) : ("needs_review" as const) };
}

/** Full pipeline for one stored document. Busy or failed extraction leaves it failed with a reason, ready to retry. */
export async function processDocument(ws: string, docId: number) {
  const [doc] = await sql`select d.client_id, f.bytes, f.mime from tallyhouse.documents d join tallyhouse.files f on f.sha = d.file_sha where d.ws = ${ws} and d.id = ${docId}`;
  if (!doc) throw new Error("not found");
  await sql`update tallyhouse.documents set status = 'processing', error = null where ws = ${ws} and id = ${docId}`;
  try {
    const r = await extract(Buffer.from(doc.bytes), doc.mime);
    const f = await finalize(ws, doc.client_id, docId, r.data, r.confidence);
    await sql`update tallyhouse.documents set status = ${f.status}, data = ${sql.json(f.data)}, confidence = ${sql.json(f.confidence)}, issues = ${sql.json(f.issues)},
        model = ${r.model}, ms = ${r.ms}, duplicate_of = ${f.duplicateOf}, rule_applied = ${f.ruleApplied}, edited_fields = '{}',
        approved_at = ${f.status === "approved" ? sql`now()` : null}, approved_by = ${f.status === "approved" ? "Auto-check" : null}
      where ws = ${ws} and id = ${docId}`;
    await sql`insert into tallyhouse.audit_log (ws, actor, kind, summary, data, client_id, document_id) values (${ws}, 'Extraction', 'extracted',
      ${`Read ${f.data.vendor_name ?? "a document"}${f.data.total != null ? `, ${f.data.currency ?? ""} ${f.data.total}` : ""}: ${f.status === "approved" ? "all checks passed, approved" : `${f.issues.length} to check`}`},
      ${sql.json({ ms: r.ms, issues: f.issues.map((i) => i.message), rule: f.ruleApplied })}, ${doc.client_id}, ${docId})`;
    if (f.status === "approved") await matchTransactions(ws, doc.client_id);
  } catch (e) {
    const busy = e instanceof BusyError;
    await sql`update tallyhouse.documents set status = 'failed', error = ${busy ? "busy" : "We couldn't read this document. Try a clearer copy."} where ws = ${ws} and id = ${docId}`;
    if (!busy) console.error("extract failed", e);
    throw e;
  }
}
