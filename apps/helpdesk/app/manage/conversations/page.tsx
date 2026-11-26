import Link from "next/link";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { ws } from "@/lib/session";
import { when } from "@/lib/format";

export const dynamic = "force-dynamic";
const VIEWS = { all: "All", answered: "Answered", abstained: "Refused", wrong: "Marked not right", widget: "From website" } as const;

export default async function Conversations({ searchParams }: { searchParams: Promise<{ view?: keyof typeof VIEWS }> }) {
  const view = (await searchParams).view ?? "all";
  const w = await ws();
  const rows = await sql`select q.*, p.name from larkspur.questions q left join larkspur.people p on p.ws = q.ws and p.id = q.person_id
    where q.ws = ${w} and (${view} = 'all' or q.status = ${view} or (${view} = 'wrong' and q.feedback = 'wrong') or (${view} = 'widget' and q.channel = 'widget'))
    order by q.at desc limit 200`;
  return (
    <Shell title="Conversations">
      <div className="page-head">
        <div className="seg">
          {(Object.keys(VIEWS) as (keyof typeof VIEWS)[]).map((k) => (
            <Link key={k} href={`/manage/conversations?view=${k}`} className={k === view ? "on" : undefined}>
              {VIEWS[k]}
            </Link>
          ))}
        </div>
      </div>
      <div className="card table-card">
        <table className="t">
          <thead>
            <tr>
              <th>When</th>
              <th>From</th>
              <th style={{ width: "45%" }}>Question and answer</th>
              <th>Sources</th>
              <th>Result</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} style={{ verticalAlign: "top" }}>
                <td className="nowrap small">{when(r.at)}</td>
                <td>
                  {r.name ?? "Website visitor"}
                  <small>{r.channel === "widget" ? "Website widget" : r.audience === "owner" ? "Owner portal" : "Resident portal"}</small>
                </td>
                <td>
                  <b style={{ display: "block", fontWeight: 600 }}>{r.question}</b>
                  <span className="muted">{r.status === "answered" ? r.answer.replace(/\s?\[\d+\]/g, "") : "Not in the documents. Routed to " + (r.route ?? "leasing").replace("_", " ") + "."}</span>
                </td>
                <td className="small">
                  {(r.citations as { id: string; doc_id: string; doc_title: string; clause: string; quote: string }[]).map((c) => (
                    <Link key={c.id} href={`/manage/knowledge/${c.doc_id}?clause=${encodeURIComponent(c.id)}&q=${encodeURIComponent(c.quote)}`} style={{ display: "block" }}>
                      {c.doc_title}, {c.clause}
                    </Link>
                  ))}
                </td>
                <td>
                  <span className={`pill ${r.status === "answered" ? "p-green" : "p-amber"}`}>{r.status === "answered" ? "Answered" : "Refused"}</span>
                  {r.feedback === "wrong" && <small style={{ color: "var(--red)" }}>Marked not right</small>}
                  {r.feedback === "helpful" && <small>Marked helpful</small>}
                  {r.resolved_by_doc && <small>Team answer added</small>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="empty">No conversations yet. Questions from the resident portal, owner portal and website widget all show up here.</p>}
      </div>
    </Shell>
  );
}
