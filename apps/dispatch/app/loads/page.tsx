import Link from "next/link";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { ws } from "@/lib/session";
import { SHIP, usd, when } from "@/lib/format";

export const dynamic = "force-dynamic";
const VIEWS = { active: "On the road", risk: "At risk", booked: "Booked", delivered: "Delivered", all: "All" } as const;
type View = keyof typeof VIEWS;

export default async function Loads({ searchParams }: { searchParams: Promise<{ view?: View; q?: string; customer?: string }> }) {
  const sp = await searchParams;
  const view: View = sp.view && sp.view in VIEWS ? sp.view : sp.q ? "all" : "active";
  const q = (sp.q ?? "").trim();
  const like = `%${q.toLowerCase()}%`;
  const w = await ws();
  const rows = await sql`select s.*, c.company from kestrel.shipments s join kestrel.customers c on c.ws = s.ws and c.id = s.customer_id
    where s.ws = ${w}
      and (${view} = 'all' or (${view} = 'active' and s.status in ('picked_up','in_transit','delayed','out_for_delivery','exception'))
        or (${view} = 'risk' and s.status in ('delayed','exception')) or (${view} = 'booked' and s.status = 'booked') or (${view} = 'delivered' and s.status = 'delivered'))
      and (${q} = '' or lower(s.pro) like ${like} or lower(coalesce(s.po,'')) like ${like} or lower(c.company) like ${like} or lower(s.destination) like ${like} or lower(s.origin) like ${like})
      and (${sp.customer ?? ""} = '' or s.customer_id = ${sp.customer ?? ""})
    order by case when s.status in ('delayed','exception') then 0 else 1 end, case when s.status = 'delivered' then -extract(epoch from s.eta) else extract(epoch from s.eta) end`;
  return (
    <Shell title="Loads">
      <div className="page-head" style={{ flexWrap: "wrap" }}>
        <div className="seg">
          {(Object.keys(VIEWS) as View[]).map((k) => (
            <Link key={k} href={`/loads?view=${k}${q ? `&q=${encodeURIComponent(q)}` : ""}`} className={k === view ? "on" : undefined}>
              {VIEWS[k]}
            </Link>
          ))}
        </div>
        {q && (
          <span className="muted">
            Matching &ldquo;{q}&rdquo;, <Link href="/loads">clear</Link>
          </span>
        )}
      </div>
      <div className="card table-card">
        <table className="t">
          <thead>
            <tr>
              <th>PRO</th>
              <th>Customer</th>
              <th>Lane</th>
              <th>Status</th>
              <th>{view === "delivered" ? "Delivered" : "ETA"}</th>
              <th>Delivery window</th>
              <th>Driver</th>
              <th className="r">Rate</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.pro}>
                <td className="nowrap">
                  <Link className="row-link" href={`/loads/${s.pro}`}>
                    {s.pro}
                  </Link>
                  <small>{s.po}</small>
                </td>
                <td>{s.company}</td>
                <td>
                  {s.origin} to {s.destination}
                  <small>
                    {s.mode}, {s.pieces} pcs, {Number(s.weight_lb).toLocaleString()} lb
                  </small>
                </td>
                <td>
                  <span className={`pill ${SHIP[s.status][1]}`}>{SHIP[s.status][0]}</span>
                </td>
                <td className="nowrap">{when(s.delivered_at ?? s.eta)}</td>
                <td>{s.delivery_window ?? <span className="muted">Not set</span>}</td>
                <td className="nowrap">{s.driver ?? <span className="muted">Unassigned</span>}</td>
                <td className="r">{usd(s.rate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="empty">No loads match.</p>}
      </div>
    </Shell>
  );
}
