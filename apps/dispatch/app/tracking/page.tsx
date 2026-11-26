import Link from "next/link";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { ws } from "@/lib/session";
import { when } from "@/lib/format";

export const dynamic = "force-dynamic";
const COLS: [string, string, string[]][] = [
  ["booked", "Booked", ["booked"]],
  ["picked", "Picked up", ["picked_up"]],
  ["moving", "In transit", ["in_transit"]],
  ["risk", "At risk", ["delayed", "exception"]],
  ["ofd", "Out for delivery", ["out_for_delivery"]],
  ["done", "Delivered, last 48 h", ["delivered"]],
];

export default async function Tracking() {
  const w = await ws();
  const rows = await sql`select s.pro, s.status, s.origin, s.destination, s.eta, s.delivered_at, s.driver, c.company,
      (select detail from kestrel.events e where e.ws = s.ws and e.pro = s.pro order by at desc limit 1) as last
    from kestrel.shipments s join kestrel.customers c on c.ws = s.ws and c.id = s.customer_id
    where s.ws = ${w} and (s.status <> 'delivered' or s.delivered_at > now() - interval '48 hours') order by s.eta`;
  return (
    <Shell title="Tracking board">
      <div className="board">
        {COLS.map(([key, label, statuses]) => {
          const items = rows.filter((r) => statuses.includes(r.status));
          return (
            <section key={key} className="col" aria-label={label}>
              <h3>
                {label} <span>{items.length}</span>
              </h3>
              {items.map((r) => (
                <Link key={r.pro} href={`/loads/${r.pro}`} className={`load ${r.status === "exception" ? "bad" : r.status === "delayed" ? "risk" : ""}`}>
                  <b>{r.pro}</b>
                  <span>{r.company}</span>
                  <span className="muted">
                    {r.origin.split(",")[0]} to {r.destination.split(",")[0]}
                  </span>
                  <span className="muted">{r.status === "delivered" ? `Delivered ${when(r.delivered_at)}` : `ETA ${when(r.eta)}`}</span>
                  {(r.status === "delayed" || r.status === "exception") && <span style={{ color: r.status === "exception" ? "var(--red)" : "var(--amber)" }}>{String(r.last).split(".")[0]}</span>}
                </Link>
              ))}
            </section>
          );
        })}
      </div>
    </Shell>
  );
}
