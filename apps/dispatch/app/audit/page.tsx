import Link from "next/link";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { ws } from "@/lib/session";
import { when } from "@/lib/format";

export const dynamic = "force-dynamic";
const FILTERS = { all: "Everything", agent: "Agent", people: "People", changes: "Changes made" } as const;

export default async function Audit({ searchParams }: { searchParams: Promise<{ who?: keyof typeof FILTERS }> }) {
  const who = (await searchParams).who ?? "all";
  const w = await ws();
  const rows = await sql`select a.*, c.subject from kestrel.audit_log a left join kestrel.conversations c on c.ws = a.ws and c.id = a.conversation_id
    where a.ws = ${w} and (${who} = 'all' or (${who} = 'agent' and a.actor like 'Agent%') or (${who} = 'people' and a.actor not like 'Agent%' and a.actor <> 'System')
      or (${who} = 'changes' and a.kind in ('sent','updated','claim_opened','quote_sent','tracking','policy','settings')))
    order by a.id desc limit 400`;
  return (
    <Shell title="Audit log">
      <div className="page-head">
        <div className="seg">
          {(Object.keys(FILTERS) as (keyof typeof FILTERS)[]).map((k) => (
            <Link key={k} href={`/audit?who=${k}`} className={k === who ? "on" : undefined}>{FILTERS[k]}</Link>
          ))}
        </div>
        <p className="muted small" style={{ margin: "0 0 0 8px" }}>Every agent step, approval and change, with who did it. Entries can&apos;t be edited.</p>
      </div>
      <div className="card table-card">
        <table className="t">
          <thead><tr><th>Time</th><th>Who</th><th>What</th><th>Conversation</th><th>Details</th></tr></thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id} style={{ verticalAlign: "top" }}>
                <td className="nowrap small">{when(a.at)}</td>
                <td className="nowrap" style={{ fontWeight: 600, color: a.actor.startsWith("Agent") ? "var(--accent)" : a.actor === "System" ? "var(--muted)" : undefined }}>{a.actor}</td>
                <td>{a.summary}</td>
                <td className="small">{a.conversation_id ? <Link href={`/inbox?view=all&c=${a.conversation_id}`}>{a.subject}</Link> : ""}</td>
                <td>{Object.keys(a.data ?? {}).length > 0 && <details><summary className="small" style={{ cursor: "pointer", color: "var(--accent)" }}>View</summary><pre>{JSON.stringify(a.data, null, 2)}</pre></details>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="empty">Nothing yet.</p>}
      </div>
    </Shell>
  );
}
