import Link from "next/link";
import { notFound } from "next/navigation";
import { FileCheck2 } from "lucide-react";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { PORTAL_CUSTOMER, ws } from "@/lib/session";
import { SHIP, when } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function PortalShipment({ params }: { params: Promise<{ pro: string }> }) {
  const w = await ws();
  const [s] = await sql`select * from kestrel.shipments where ws = ${w} and customer_id = ${PORTAL_CUSTOMER.id} and pro = ${(await params).pro.toUpperCase()}`;
  if (!s) notFound();
  const events = await sql`select * from kestrel.events where ws = ${w} and pro = ${s.pro} order by at desc`;
  const progress = { booked: 0, picked_up: 15, in_transit: 50, delayed: 50, exception: 60, out_for_delivery: 85, delivered: 100 }[s.status as string] ?? 0;
  return (
    <Shell title={<><Link href="/portal">Shipments</Link> / {s.pro}</>}>
      <div className="grid2" style={{ gridTemplateColumns: "minmax(0, 1.5fr) minmax(0, 1fr)", alignItems: "start" }}>
        <div className="stack">
          <div className="card card-b" style={{ paddingTop: 18 }}>
            <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 14 }}>
              <h2 style={{ margin: 0, fontSize: 20 }}>{s.po}</h2>
              <span className={`pill ${SHIP[s.status][1]}`}>{SHIP[s.status][0]}</span>
              <span className="muted">{s.pro}</span>
            </div>
            <div className="lane"><span>{s.origin}</span><i><b style={{ left: `calc(${progress}% - 6px)` }} /></i><span>{s.destination}</span></div>
            <div className="grid2" style={{ marginTop: 16, gap: 10 }}>
              <div><span className="muted small">{s.delivered_at ? "Delivered" : "Estimated arrival"}</span><div style={{ fontSize: 16, fontWeight: 600 }}>{when(s.delivered_at ?? s.eta)}</div></div>
              <div><span className="muted small">Delivery window</span><div style={{ fontSize: 16, fontWeight: 600 }}>{s.delivery_window ?? "Not set yet"}</div></div>
            </div>
          </div>
          <div className="card card-b" style={{ paddingTop: 16 }}>
            <b style={{ display: "block", marginBottom: 12 }}>Tracking</b>
            <ul className="tl">
              {events.map((e) => (<li key={e.id} className={e.kind}><b>{e.detail}</b><span>{e.location}, {when(e.at)}</span></li>))}
              {!events.length && <li className="note"><b>Pickup planned {when(s.pickup_at)}</b></li>}
            </ul>
          </div>
        </div>
        <div className="stack">
          {s.status === "delivered" && (
            <Link href={`/portal/shipments/${s.pro}/pod`} className="card card-b" style={{ paddingTop: 16, display: "flex", gap: 12, alignItems: "center", textDecoration: "none", color: "inherit" }}>
              <FileCheck2 size={22} color="var(--green)" aria-hidden />
              <span><b style={{ display: "block" }}>Proof of delivery</b><span className="muted small">Signed by {s.pod_signed_by}</span></span>
            </Link>
          )}
          <div className="card card-b" style={{ paddingTop: 16 }}>
            <dl className="kv">
              <dt>Freight</dt><dd>{s.commodity}, {s.pieces} pcs</dd>
              <dt>Weight</dt><dd>{Number(s.weight_lb).toLocaleString()} lb</dd>
              <dt>Service</dt><dd>{s.mode}</dd>
              <dt>Receiving</dt><dd>{s.delivery_contact ?? "Not set"}</dd>
            </dl>
          </div>
          <Link className="btn" href={`/portal/requests?new=1&about=${s.pro}`}>Ask about this shipment</Link>
        </div>
      </div>
    </Shell>
  );
}
