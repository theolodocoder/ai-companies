import Link from "next/link";
import { notFound } from "next/navigation";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { EventForm } from "@/components/event-form";
import { ws } from "@/lib/session";
import { CLAIM, CONV, SHIP, usd, when } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Load({ params }: { params: Promise<{ pro: string }> }) {
  const { pro } = await params;
  const w = await ws();
  const [s] = await sql`select s.*, c.company, c.contact, c.email from kestrel.shipments s join kestrel.customers c on c.ws = s.ws and c.id = s.customer_id where s.ws = ${w} and s.pro = ${pro.toUpperCase()}`;
  if (!s) notFound();
  const [events, convs, claims] = await Promise.all([
    sql`select * from kestrel.events where ws = ${w} and pro = ${s.pro} order by at desc`,
    sql`select id, subject, status, last_at from kestrel.conversations where ws = ${w} and pro = ${s.pro} order by last_at desc`,
    sql`select number, kind, status, amount from kestrel.claims where ws = ${w} and pro = ${s.pro}`,
  ]);
  const progress = { booked: 0, picked_up: 15, in_transit: 50, delayed: 50, exception: 60, out_for_delivery: 85, delivered: 100 }[s.status as string] ?? 0;
  return (
    <Shell title={<><Link href="/loads">Loads</Link> / {s.pro}</>}>
      <div className="grid2" style={{ gridTemplateColumns: "minmax(0, 1.5fr) minmax(0, 1fr)", alignItems: "start" }}>
        <div className="stack">
          <div className="card card-b" style={{ paddingTop: 18 }}>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 14 }}>
              <h2 style={{ margin: 0, fontSize: 20 }}>{s.pro}</h2>
              <span className={`pill ${SHIP[s.status][1]}`}>{SHIP[s.status][0]}</span>
              <span className="muted">
                {s.po}, <Link href={`/customers/${s.customer_id}`}>{s.company}</Link>
              </span>
            </div>
            <div className="lane">
              <span>{s.origin}</span>
              <i>
                <b style={{ left: `calc(${progress}% - 6px)` }} />
              </i>
              <span>{s.destination}</span>
            </div>
            <div className="grid3" style={{ marginTop: 16, gap: 10 }}>
              <div>
                <span className="muted small">Picked up</span>
                <div>{s.status === "booked" ? `Planned ${when(s.pickup_at)}` : when(s.pickup_at)}</div>
              </div>
              <div>
                <span className="muted small">{s.delivered_at ? "Delivered" : "ETA"}</span>
                <div style={{ color: ["delayed", "exception"].includes(s.status) ? "var(--red)" : undefined }}>{when(s.delivered_at ?? s.eta)}</div>
              </div>
              <div>
                <span className="muted small">Delivery window</span>
                <div>{s.delivery_window ?? "Not set"}</div>
              </div>
            </div>
          </div>
          <div className="card card-b" style={{ paddingTop: 16 }}>
            <b style={{ display: "block", marginBottom: 12 }}>Tracking</b>
            <ul className="tl">
              {events.map((e) => (
                <li key={e.id} className={e.kind}>
                  <b>{e.detail}</b>
                  <span>
                    {e.location}, {when(e.at)}
                  </span>
                </li>
              ))}
              {!events.length && <li className="note"><b>Not picked up yet</b></li>}
            </ul>
          </div>
          {s.status !== "delivered" && (
            <div className="card card-b" style={{ paddingTop: 16 }}>
              <b style={{ display: "block", marginBottom: 12 }}>Add a tracking update</b>
              <EventForm pro={s.pro} />
            </div>
          )}
        </div>
        <div className="stack">
          <div className="card card-b" style={{ paddingTop: 16 }}>
            <dl className="kv">
              <dt>Equipment</dt>
              <dd>{s.mode === "LTL" ? "LTL" : s.mode === "Reefer" ? "53' reefer" : "53' dry van"}</dd>
              <dt>Freight</dt>
              <dd>
                {s.commodity}, {s.pieces} pcs, {Number(s.weight_lb).toLocaleString()} lb
              </dd>
              <dt>Driver</dt>
              <dd>{s.driver ? `${s.driver}, ${s.truck}` : "Not assigned"}</dd>
              <dt>Receiving</dt>
              <dd>{s.delivery_contact ?? "Not set"}</dd>
              <dt>Rate</dt>
              <dd>{usd(s.rate)}</dd>
              <dt>Customer</dt>
              <dd>
                {s.contact}, {s.email}
              </dd>
              {s.pod_signed_by && (
                <>
                  <dt>POD</dt>
                  <dd>Signed by {s.pod_signed_by}</dd>
                </>
              )}
            </dl>
            {s.notes && <p style={{ margin: "12px 0 0", whiteSpace: "pre-wrap" }} className="small">{s.notes}</p>}
          </div>
          <div className="card">
            <div className="card-h">
              <h2>Emails about this load</h2>
            </div>
            <table className="t">
              <tbody>
                {convs.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <Link className="row-link" href={`/inbox?view=all&c=${c.id}`}>
                        {c.subject}
                      </Link>
                      <small>{when(c.last_at)}</small>
                    </td>
                    <td className="r">
                      <span className={`pill ${CONV[c.status][1]}`}>{CONV[c.status][0]}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!convs.length && <p className="empty">None.</p>}
          </div>
          {claims.length > 0 && (
            <div className="card">
              <div className="card-h">
                <h2>Claims</h2>
              </div>
              <table className="t">
                <tbody>
                  {claims.map((c) => (
                    <tr key={c.number}>
                      <td>
                        <Link className="row-link" href="/claims">
                          Claim {c.number}
                        </Link>
                        <small>{c.kind}</small>
                      </td>
                      <td>{usd(c.amount)}</td>
                      <td className="r">
                        <span className={`pill ${CLAIM[c.status][1]}`}>{CLAIM[c.status][0]}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </Shell>
  );
}
