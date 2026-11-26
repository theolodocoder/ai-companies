"use server";

import { revalidatePath } from "next/cache";
import { sql } from "@ai/core/db";
import { workspaceId } from "@ai/core/workspace";
import { Extracted, validate, type FieldKey } from "./schema";

const REVIEWER = "Sam Whitaker";

/** Saves a reviewer's corrections. Edited fields count as confirmed, so their low-confidence flags clear. */
export async function saveReview(id: number, input: unknown, approve: boolean) {
  const ws = await workspaceId();
  const data = Extracted.parse(input);
  const [doc] = await sql`select data, confidence, edited_fields from tallyhouse.documents where ws = ${ws} and id = ${id}`;
  if (!doc) throw new Error("not found");
  const edited = new Set<string>(doc.edited_fields);
  for (const k of Object.keys(data) as FieldKey[]) if (JSON.stringify(data[k]) !== JSON.stringify(doc.data?.[k])) edited.add(k);
  const conf = { ...(doc.confidence ?? {}) };
  for (const k of edited) conf[k] = 1;
  const issues = validate(data, conf);
  await sql`update tallyhouse.documents set data = ${sql.json(data)}, confidence = ${sql.json(conf)}, issues = ${sql.json(issues)},
      edited_fields = ${[...edited]},
      status = ${approve ? "approved" : "needs_review"},
      approved_at = ${approve ? sql`now()` : null}, approved_by = ${approve ? (issues.length ? `${REVIEWER} (with ${issues.length} open issue${issues.length > 1 ? "s" : ""})` : REVIEWER) : null}
    where ws = ${ws} and id = ${id}`;
  revalidatePath("/");
  return { issues };
}

export async function reopen(id: number) {
  const ws = await workspaceId();
  await sql`update tallyhouse.documents set status = 'needs_review', approved_at = null, approved_by = null where ws = ${ws} and id = ${id} and status = 'approved'`;
  revalidatePath("/");
}

export async function deleteDocument(id: number) {
  const ws = await workspaceId();
  await sql`delete from tallyhouse.documents where ws = ${ws} and id = ${id}`;
  revalidatePath("/");
}

export async function resetWorkspace() {
  const ws = await workspaceId();
  await sql`delete from tallyhouse.workspaces where id = ${ws}`;
  await sql`select tallyhouse.ensure_workspace(${ws})`;
  revalidatePath("/");
}
