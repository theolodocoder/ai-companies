import Link from "next/link";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { StatusSelect } from "@/components/status-select";
import { ws } from "@/lib/session";
import { CLAIM, usd, dayYear } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Claims() {
  const w = await ws();
  const rows = await sql`select cl.*, c.company, s.delivered_at, s.pod_signed_by from kestrel.claims cl join kestrel.customers c on c.ws = cl.ws and c.id = cl.customer_id
    left join kestrel.shipments s on s.ws = cl.ws and s.pro = cl.pro where cl.ws = ${w} order by cl.opened_at desc`;
  const open = rows.filter((r) => ["open", "investigating"].includes(r.status));
  const [{ fromAgent }] = await sql`select count(*)::int as "fromAgent" from kestrel.audit_log where ws = ${w} and kind = 'claim_opened'`;
  return (
    <Shell title="Claims">
      <div className="grid3" style={{ marginBottom: 16 }}>
        <div className="card stat"><small>Open claims</small><b>{open.length}</b><span>{usd(open.reduce((s, r) => s + Number(r.amount ?? 0), 0))} claimed</span></div>
        <div className="card stat"><small>Decide within</small><b>30 days</b><span>acknowledge within 2 business days</span></div>
        <div className="card stat"><small>Opened by the agent</small><b>{fromAgent}</b><span>from customer emails, after approval</span></div>
      </div>
      <div className="card table-card">
        <table className="t">
          <thead>
            <tr><th>Claim</th><th>Customer</th><th>Shipment</th><th>What happened</th><th className="r">Amount</th><th>Opened</th><th>Status</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.number}>
                <td className="nowrap"><b>{r.number}</b><small>{r.kind}</small></td>
                <td>{r.company}</td>
                <td className="nowrap"><Link href={`/loads/${r.pro}`}>{r.pro}</Link>{r.pod_signed_by && <small>POD signed by {r.pod_signed_by}</small>}</td>
                <td style={{ maxWidth: 340 }}>{r.description}</td>
                <td className="r">{r.amount != null ? usd(r.amount) : <span className="muted">Pending</span>}</td>
                <td className="nowrap">{dayYear(r.opened_at)}</td>
                <td><StatusSelect kind="claim" number={r.number} value={r.status} options={Object.entries(CLAIM).map(([k, [l]]) => [k, l])} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="empty">No claims.</p>}
      </div>
    </Shell>
  );
}
