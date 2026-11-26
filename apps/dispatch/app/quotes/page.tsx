import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { RateCalc } from "@/components/rate-calc";
import { StatusSelect } from "@/components/status-select";
import { ws } from "@/lib/session";
import { QUOTE, usd, dayYear } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Quotes() {
  const w = await ws();
  const rows = await sql`select * from kestrel.quotes where ws = ${w} order by created_at desc`;
  const decided = rows.filter((r) => ["won", "lost"].includes(r.status));
  return (
    <Shell title="Quotes">
      <div className="grid2" style={{ gridTemplateColumns: "minmax(0, 1.6fr) minmax(0, 1fr)", alignItems: "start" }}>
        <div className="stack">
          <div className="grid3">
            <div className="card stat"><small>Open quotes</small><b>{rows.filter((r) => r.status === "sent").length}</b><span>{usd(rows.filter((r) => r.status === "sent").reduce((s, r) => s + Number(r.total), 0))}</span></div>
            <div className="card stat"><small>Win rate</small><b>{decided.length ? `${Math.round((100 * decided.filter((r) => r.status === "won").length) / decided.length)}%` : "None yet"}</b><span>{decided.length} decided</span></div>
            <div className="card stat"><small>Valid for</small><b>7 days</b><span>from the quotes policy</span></div>
          </div>
          <div className="card table-card">
            <table className="t">
              <thead><tr><th>Quote</th><th>For</th><th>Lane</th><th>Freight</th><th className="r">Total</th><th>Status</th></tr></thead>
              <tbody>
                {rows.map((q) => (
                  <tr key={q.number}>
                    <td className="nowrap"><b>{q.number}</b><small>{dayYear(q.created_at)}</small></td>
                    <td>{q.company}<small>{q.contact_email}</small></td>
                    <td>{q.origin} to {q.destination}<small>{q.miles} mi</small></td>
                    <td>{q.mode}, {q.pallets} pallets<small>{Number(q.weight_lb).toLocaleString()} lb{q.accessorials.length ? `, ${q.accessorials.join(", ").replace(/_/g, " ")}` : ""}</small></td>
                    <td className="r"><b>{usd(q.total)}</b></td>
                    <td><StatusSelect kind="quote" number={q.number} value={q.status} options={[["sent", "Sent"], ["won", "Won"], ["lost", "Lost"]]} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="card card-b" style={{ paddingTop: 16 }}>
          <b style={{ display: "block", marginBottom: 4 }}>Rate calculator</b>
          <p className="muted small" style={{ margin: "0 0 12px" }}>The same rate table the agent uses when it quotes from an email.</p>
          <RateCalc />
        </div>
      </div>
    </Shell>
  );
}
