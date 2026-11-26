import Link from "next/link";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { ws } from "@/lib/session";
import { usd, dayYear } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Customers() {
  const w = await ws();
  const rows = await sql`select c.*,
      count(s.pro) filter (where s.status not in ('delivered'))::int as active,
      count(s.pro) filter (where s.status = 'delivered')::int as delivered,
      count(s.pro) filter (where s.status = 'delivered' and s.delivered_at <= s.eta + interval '1 hour')::int as on_time,
      coalesce(sum(s.rate) filter (where s.pickup_at > now() - interval '90 days'), 0)::float as revenue,
      (select count(*)::int from kestrel.conversations v where v.ws = c.ws and v.customer_id = c.id and v.status <> 'done') as open_threads
    from kestrel.customers c left join kestrel.shipments s on s.ws = c.ws and s.customer_id = c.id
    where c.ws = ${w} group by c.ws, c.id order by revenue desc`;
  return (
    <Shell title="Customers">
      <div className="card table-card">
        <table className="t">
          <thead>
            <tr>
              <th>Customer</th>
              <th>Contact</th>
              <th className="r">Active loads</th>
              <th className="r">On time</th>
              <th className="r">Revenue, 90 days</th>
              <th className="r">Open emails</th>
              <th>Since</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id}>
                <td>
                  <Link className="row-link" href={`/customers/${c.id}`}>
                    {c.company}
                  </Link>
                  <small>
                    {c.id}, {c.city}
                  </small>
                </td>
                <td>
                  {c.contact}
                  <small>{c.email}</small>
                </td>
                <td className="r">{c.active}</td>
                <td className="r">{c.delivered ? `${Math.round((100 * c.on_time) / c.delivered)}%` : ""}</td>
                <td className="r">{usd(c.revenue)}</td>
                <td className="r">{c.open_threads || ""}</td>
                <td className="nowrap">{dayYear(c.since)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Shell>
  );
}
