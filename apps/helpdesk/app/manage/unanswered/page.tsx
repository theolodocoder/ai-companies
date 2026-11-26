import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { GapForm } from "@/components/gap-form";
import { ws } from "@/lib/session";
import { ago } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Unanswered() {
  const w = await ws();
  const rows = await sql`select q.id, q.question, q.at, q.audience, q.channel, p.name from larkspur.questions q left join larkspur.people p on p.ws = q.ws and p.id = q.person_id
    where q.ws = ${w} and q.status = 'abstained' and q.resolved_by_doc is null order by q.at desc`;
  return (
    <Shell title="Unanswered">
      <p className="muted" style={{ margin: "0 0 16px", maxWidth: "70ch" }}>
        These are questions the assistant refused because the answer isn&apos;t in your documents. Write the answer once and it goes into the knowledge base, so the next person gets it straight away, with a citation.
      </p>
      <div className="stack" style={{ maxWidth: 820 }}>
        {rows.map((r) => (
          <div key={r.id} className="card card-b" style={{ paddingTop: 14 }}>
            <b>{r.question}</b>
            <div className="muted small">
              {r.name ?? "Website visitor"}, {r.channel === "widget" ? "website widget" : r.audience === "owner" ? "owner portal" : "resident portal"}, {ago(r.at)}
            </div>
            <GapForm id={Number(r.id)} question={r.question} audience={r.audience} />
          </div>
        ))}
        {!rows.length && <div className="card empty">Nothing waiting. Every question so far was answered from your documents.</div>}
      </div>
    </Shell>
  );
}
