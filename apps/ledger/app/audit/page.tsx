import Link from "next/link";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { ws } from "@/lib/session";
import { when } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Audit() {
  const w = await ws();
  const rows = await sql`select a.*, c.name as client from tallyhouse.audit_log a left join tallyhouse.clients c on c.ws = a.ws and c.id = a.client_id where a.ws = ${w} order by a.id desc limit 300`;
  return (
    <Shell title="Activity log">
      <div className="card table-card">
        <table className="t">
          <thead><tr><th>When</th><th>Who</th><th>What</th><th>Client</th></tr></thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id}>
                <td className="nowrap small">{when(a.at)}</td>
                <td className="nowrap" style={{ fontWeight: 600, color: ["Extraction", "Auto-match"].includes(a.actor) ? "var(--accent)" : undefined }}>{a.actor}</td>
                <td>{a.document_id && a.client_id ? <Link href={`/c/${a.client_id}/documents/${a.document_id}`}>{a.summary}</Link> : a.summary}</td>
                <td className="small">{a.client}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="empty">Nothing yet. Reading, approving, matching, rules and exports all show up here.</p>}
      </div>
    </Shell>
  );
}
