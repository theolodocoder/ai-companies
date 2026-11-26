import Link from "next/link";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { ws } from "@/lib/session";
import { SHIP, day, time } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Appointments() {
  const w = await ws();
  const rows = await sql`select s.*, c.company from kestrel.shipments s join kestrel.customers c on c.ws = s.ws and c.id = s.customer_id
    where s.ws = ${w} and s.status <> 'delivered' and s.eta < now() + interval '5 days' order by s.eta`;
  const pickups = await sql`select s.*, c.company from kestrel.shipments s join kestrel.customers c on c.ws = s.ws and c.id = s.customer_id
    where s.ws = ${w} and s.status = 'booked' order by s.pickup_at`;
  const byDay = new Map<string, (typeof rows)[number][]>();
  for (const r of rows) byDay.set(day(r.eta), [...(byDay.get(day(r.eta)) ?? []), r]);
  return (
    <Shell title="Appointments">
      <div className="grid2" style={{ gridTemplateColumns: "minmax(0, 1.6fr) minmax(0, 1fr)", alignItems: "start" }}>
        <div className="stack">
          {[...byDay.entries()].map(([d, items]) => (
            <div key={d} className="card table-card">
              <div className="card-h">
                <h2>Deliveries, {d}</h2>
                <span className="muted small">{items.length} loads</span>
              </div>
              <table className="t">
                <tbody>
                  {items.map((s) => {
                    const noWindow = !s.delivery_window;
                    return (
                      <tr key={s.pro}>
                        <td className="nowrap" style={{ width: 90 }}>
                          <b>{time(s.eta)}</b>
                          <small>ETA</small>
                        </td>
                        <td>
                          <Link className="row-link" href={`/loads/${s.pro}`}>
                            {s.pro}
                          </Link>{" "}
                          {s.company}
                          <small>{s.destination}</small>
                        </td>
                        <td>
                          {noWindow ? <span className="pill p-amber">No appointment yet</span> : s.delivery_window}
                          {s.delivery_contact && <small>{s.delivery_contact}</small>}
                        </td>
                        <td className="r">
                          <span className={`pill ${SHIP[s.status][1]}`}>{SHIP[s.status][0]}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ))}
          {!byDay.size && <div className="card empty">No deliveries in the next 5 days.</div>}
        </div>
        <div className="card table-card">
          <div className="card-h">
            <h2>Upcoming pickups</h2>
          </div>
          <table className="t">
            <tbody>
              {pickups.map((s) => (
                <tr key={s.pro}>
                  <td className="nowrap">
                    <b>{day(s.pickup_at)}</b>
                    <small>{time(s.pickup_at)}</small>
                  </td>
                  <td>
                    <Link className="row-link" href={`/loads/${s.pro}`}>
                      {s.pro}
                    </Link>
                    <small>
                      {s.company}, {s.origin}
                    </small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Shell>
  );
}
