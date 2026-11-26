import { sql } from "@ai/core/db";
import { workspaceId } from "@ai/core/workspace";
import { SAMPLES } from "@/lib/samples";
import { Documents, type Doc } from "./documents";

export const dynamic = "force-dynamic";

export default async function Page() {
  const ws = await workspaceId();
  await sql`select tallyhouse.ensure_workspace(${ws})`;
  const rows = await sql`select id, filename, mime, size, uploaded_at, status, data, confidence, issues, error, model, ms, approved_by, edited_fields
    from tallyhouse.documents where ws = ${ws} order by uploaded_at desc, id desc`;
  const docs = rows.map((r) => ({ ...r, id: Number(r.id), uploaded_at: new Date(r.uploaded_at).toISOString() })) as unknown as Doc[];
  return <Documents docs={docs} samples={[...SAMPLES]} />;
}
