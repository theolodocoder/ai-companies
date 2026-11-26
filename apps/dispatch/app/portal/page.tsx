import Link from "next/link";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { PORTAL_CUSTOMER, ws } from "@/lib/session";
import { SHIP, when } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Portal() {
  const w = await ws();
  const rows = await sql`select s.*, (select detail from kestrel.events e where e.ws = s.ws and e.pro = s.pro order by at desc limit 1) as last
    from kestrel.shipments s where s.ws = ${w} and s.customer_id = ${PORTAL_CUSTOMER.id}
    order by case when s.status = 'delivered' then 1 else 0 end, s.eta`;
  const moving = rows.filter((r) => !["delivered", "booked"].includes(r.status));
  return (
    <Shell title="Shipments">
      <div className="page-head">
        <div>
          <h2>Brightwell Home Goods</h2>
          <p>
            {moving.length} on the road, {rows.filter((r) => r.status === "booked").length} booked, {rows.filter((r) => r.status === "delivered").length} delivered.
          </p>
        </div>
        <div className="right">
          <Link className="btn primary" href="/portal/requests?new=1">New request</Link>
          <Link className="btn" href="/portal/quotes">Get a quote</Link>
        </div>
      </div>
      <div className="card table-card">
        <table className="t">
          <thead><tr><th>PRO</th><th>Your PO</th><th>Lane</th><th>Status</th><th>ETA or delivered</th><th>Latest</th></tr></thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.pro}>
                <td><Link className="row-link" href={`/portal/shipments/${s.pro}`}>{s.pro}</Link></td>
                <td>{s.po}</td>
                <td>{s.origin} to {s.destination}<small>{s.pieces} pcs, {Number(s.weight_lb).toLocaleString()} lb</small></td>
                <td><span className={`pill ${SHIP[s.status][1]}`}>{SHIP[s.status][0]}</span></td>
                <td className="nowrap">{when(s.delivered_at ?? s.eta)}</td>
                <td className="small" style={{ maxWidth: 280 }}>{s.last ?? "Waiting for pickup"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Shell>
  );
}
