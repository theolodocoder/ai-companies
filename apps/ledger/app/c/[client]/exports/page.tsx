import { notFound } from "next/navigation";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { ExportButton } from "@/components/export-button";
import { ws } from "@/lib/session";
import { money, when } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Exports({ params }: { params: Promise<{ client: string }> }) {
  const { client } = await params;
  const w = await ws();
  const [c] = await sql`select name from tallyhouse.clients where ws = ${w} and id = ${client}`;
  if (!c) notFound();
  const [[r], rows] = await Promise.all([
    sql`select count(*)::int as n, coalesce(sum((data->>'total')::numeric), 0)::float as total from tallyhouse.documents where ws = ${w} and client_id = ${client} and status = 'approved'`,
    sql`select * from tallyhouse.exports where ws = ${w} and client_id = ${client} order by id desc`,
  ]);
  return (
    <Shell title={`${c.name}: exports`} client={client}>
      <div className="grid2" style={{ gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.4fr)", alignItems: "start" }}>
        <div className="card card-b" style={{ paddingTop: 16 }}>
          <b style={{ display: "block", marginBottom: 4 }}>Export approved documents</b>
          <p className="muted small" style={{ margin: "0 0 12px" }}>{r.n} approved, {money(r.total)}. Exported documents are locked so nothing is booked twice.</p>
          <ExportButton client={client} ready={r.n} />
        </div>
        <div className="card table-card">
          <div className="card-h"><h2>Past exports</h2></div>
          <table className="t">
            <thead><tr><th>When</th><th>Format</th><th className="r">Documents</th><th className="r">Total</th><th>By</th><th /></tr></thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id}>
                  <td className="nowrap">{when(e.created_at)}</td>
                  <td>{e.format}</td>
                  <td className="r">{e.doc_count}</td>
                  <td className="r">{money(e.total)}</td>
                  <td>{e.by_user}</td>
                  <td className="r nowrap"><a className="btn sm" href={`/api/export?id=${e.id}&format=qbo`}>QuickBooks CSV</a> <a className="btn sm ghost" href={`/api/export?id=${e.id}&format=csv`}>CSV</a></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <p className="empty">No exports yet.</p>}
        </div>
      </div>
    </Shell>
  );
}
