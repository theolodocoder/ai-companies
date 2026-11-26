import Link from "next/link";
import { notFound } from "next/navigation";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { PORTAL_CUSTOMER, ws } from "@/lib/session";
import { when } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Pod({ params }: { params: Promise<{ pro: string }> }) {
  const w = await ws();
  const [s] = await sql`select s.*, c.company from kestrel.shipments s join kestrel.customers c on c.ws = s.ws and c.id = s.customer_id
    where s.ws = ${w} and s.customer_id = ${PORTAL_CUSTOMER.id} and s.pro = ${(await params).pro.toUpperCase()} and s.status = 'delivered'`;
  if (!s) notFound();
  const [d] = await sql`select detail from kestrel.events where ws = ${w} and pro = ${s.pro} and kind = 'delivered' order by at desc limit 1`;
  return (
    <Shell title={<><Link href={`/portal/shipments/${s.pro}`}>{s.pro}</Link> / Proof of delivery</>}>
      <article className="pod">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 18 }}>
          <div><h2>DELIVERY RECEIPT</h2><span className="muted">Kestrel Freight Lines, Columbus OH terminal</span></div>
          <div style={{ textAlign: "right" }}><b>PRO {s.pro}</b><br />{s.po}</div>
        </div>
        <table>
          <tbody>
            <tr><th>Shipper</th><td>{s.company}, {s.origin}</td><th>Delivered</th><td>{when(s.delivered_at)}</td></tr>
            <tr><th>Consignee</th><td>{s.destination}</td><th>Driver</th><td>{s.driver}, {s.truck}</td></tr>
          </tbody>
        </table>
        <table>
          <thead><tr><th>Pieces</th><th>Description</th><th>Weight</th></tr></thead>
          <tbody><tr><td>{s.pieces}</td><td>{s.commodity}</td><td>{Number(s.weight_lb).toLocaleString()} lb</td></tr></tbody>
        </table>
        <p><b>Exceptions:</b> {d?.detail.includes("noted") ? d.detail.split(". ").slice(-1)[0] : "None noted"}</p>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginTop: 28 }}>
          <div><div className="sig">{s.pod_signed_by}</div><div style={{ borderTop: "1px solid #333", paddingTop: 4, minWidth: 240 }}>Received in good order, {s.pod_signed_by}</div></div>
          <span className="muted small">Sample document</span>
        </div>
      </article>
    </Shell>
  );
}
