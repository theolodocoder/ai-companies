import Link from "next/link";
import { notFound } from "next/navigation";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { ws } from "@/lib/session";
import { CLAIM, CONV, QUOTE, SHIP, usd, when, dayYear } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Customer({ params }: { params: Promise<{ id: string }> }) {
  const w = await ws();
  const [c] = await sql`select * from kestrel.customers where ws = ${w} and id = ${(await params).id}`;
  if (!c) notFound();
  const [loads, convs, claims, quotes] = await Promise.all([
    sql`select * from kestrel.shipments where ws = ${w} and customer_id = ${c.id} order by pickup_at desc`,
    sql`select id, subject, status, last_at from kestrel.conversations where ws = ${w} and customer_id = ${c.id} order by last_at desc limit 8`,
    sql`select * from kestrel.claims where ws = ${w} and customer_id = ${c.id} order by opened_at desc`,
    sql`select * from kestrel.quotes where ws = ${w} and customer_id = ${c.id} order by created_at desc`,
  ]);
  const delivered = loads.filter((l) => l.status === "delivered");
  const onTime = delivered.filter((l) => new Date(l.delivered_at).getTime() <= new Date(l.eta).getTime() + 36e5).length;
  return (
    <Shell title={<><Link href="/customers">Customers</Link> / {c.company}</>}>
      <div className="stack">
        <div className="grid4">
          <div className="card stat"><small>Contact</small><b style={{ fontSize: 17 }}>{c.contact}</b><span>{c.email}, {c.phone}</span></div>
          <div className="card stat"><small>Loads on the road</small><b>{loads.filter((l) => !["delivered", "booked"].includes(l.status)).length}</b><span>{loads.filter((l) => l.status === "booked").length} booked</span></div>
          <div className="card stat"><small>On time</small><b>{delivered.length ? `${Math.round((100 * onTime) / delivered.length)}%` : "None yet"}</b><span>{delivered.length} delivered</span></div>
          <div className="card stat"><small>Terms</small><b style={{ fontSize: 17 }}>{c.terms}</b><span>Customer since {dayYear(c.since)}</span></div>
        </div>
        <div className="grid2" style={{ gridTemplateColumns: "minmax(0, 1.5fr) minmax(0, 1fr)", alignItems: "start" }}>
          <div className="card table-card">
            <div className="card-h"><h2>Loads</h2></div>
            <table className="t">
              <tbody>
                {loads.map((s) => (
                  <tr key={s.pro}>
                    <td className="nowrap"><Link className="row-link" href={`/loads/${s.pro}`}>{s.pro}</Link><small>{s.po}</small></td>
                    <td>{s.origin} to {s.destination}</td>
                    <td className="nowrap">{when(s.delivered_at ?? s.eta)}</td>
                    <td className="r"><span className={`pill ${SHIP[s.status][1]}`}>{SHIP[s.status][0]}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="stack">
            <div className="card table-card">
              <div className="card-h"><h2>Emails</h2></div>
              <table className="t"><tbody>
                {convs.map((v) => (
                  <tr key={v.id}><td><Link className="row-link" href={`/inbox?view=all&c=${v.id}`}>{v.subject}</Link><small>{when(v.last_at)}</small></td><td className="r"><span className={`pill ${CONV[v.status][1]}`}>{CONV[v.status][0]}</span></td></tr>
                ))}
              </tbody></table>
              {!convs.length && <p className="empty">None.</p>}
            </div>
            <div className="card table-card">
              <div className="card-h"><h2>Claims and quotes</h2></div>
              <table className="t"><tbody>
                {claims.map((cl) => (
                  <tr key={`c${cl.number}`}><td>Claim {cl.number}<small>{cl.pro}, {cl.kind}</small></td><td>{usd(cl.amount)}</td><td className="r"><span className={`pill ${CLAIM[cl.status][1]}`}>{CLAIM[cl.status][0]}</span></td></tr>
                ))}
                {quotes.map((q) => (
                  <tr key={`q${q.number}`}><td>Quote {q.number}<small>{q.origin} to {q.destination}</small></td><td>{usd(q.total)}</td><td className="r"><span className={`pill ${QUOTE[q.status][1]}`}>{QUOTE[q.status][0]}</span></td></tr>
                ))}
              </tbody></table>
              {!claims.length && !quotes.length && <p className="empty">None.</p>}
            </div>
          </div>
        </div>
      </div>
    </Shell>
  );
}
