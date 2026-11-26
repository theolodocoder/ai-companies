import Link from "next/link";
import { notFound } from "next/navigation";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { Review, type ReviewDoc } from "@/components/review";
import { ws } from "@/lib/session";
import { DOC } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function ReviewPage({ params }: { params: Promise<{ client: string; id: string }> }) {
  const { client, id } = await params;
  const w = await ws();
  const [d] = await sql`select d.*, (select t.description || ', ' || to_char(t.posted, 'Mon DD') from tallyhouse.transactions t where t.ws = d.ws and t.document_id = d.id limit 1) as paid_by
    from tallyhouse.documents d where d.ws = ${w} and d.client_id = ${client} and d.id = ${Number(id) || 0}`;
  if (!d) notFound();
  const [[next], [s], rules, [c]] = await Promise.all([
    sql`select id from tallyhouse.documents where ws = ${w} and client_id = ${client} and id <> ${d.id} and status in ('needs_review','failed','queued') order by uploaded_at desc limit 1`,
    sql`select min_confidence from tallyhouse.workspaces where id = ${w}`,
    sql`select name, category from tallyhouse.vendors where ws = ${w} and client_id = ${client}`,
    sql`select name from tallyhouse.clients where ws = ${w} and id = ${client}`,
  ]);
  const doc: ReviewDoc = {
    id: d.id, client, filename: d.filename, mime: d.mime, status: d.status, data: d.data, confidence: d.confidence, issues: d.issues, error: d.error, model: d.model, ms: d.ms,
    approved_by: d.approved_by, edited_fields: d.edited_fields, duplicate_of: d.duplicate_of, rule_applied: d.rule_applied, paid_by: d.paid_by, next: next ? Number(next.id) : null,
  };
  return (
    <Shell
      client={client}
      title={
        <>
          <Link href={`/c/${client}/documents`}>{c.name}</Link> / {d.data?.vendor_name ?? d.filename}
        </>
      }
      actions={<span className={`pill ${DOC[d.status][1]}`}>{DOC[d.status][0]}</span>}
    >
      <Review key={`${d.id}-${d.status}-${JSON.stringify(d.data)}`} doc={doc} minConfidence={Number(s.min_confidence)} rules={Object.fromEntries(rules.map((r) => [String(r.name).toLowerCase(), r.category]))} />
    </Shell>
  );
}
