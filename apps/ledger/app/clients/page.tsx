import Link from "next/link";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { ws } from "@/lib/session";
import { money, date } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Clients() {
  const w = await ws();
  const rows = await sql`select c.*,
      (select count(*)::int from tallyhouse.documents d where d.ws = c.ws and d.client_id = c.id and d.status in ('needs_review','failed','queued')) as review,
      (select count(*)::int from tallyhouse.documents d where d.ws = c.ws and d.client_id = c.id and d.status = 'approved') as ready,
      (select count(*)::int from tallyhouse.transactions t where t.ws = c.ws and t.client_id = c.id and t.status in ('unmatched','requested')) as missing,
      (select coalesce(sum((d.data->>'total')::numeric), 0)::float from tallyhouse.documents d where d.ws = c.ws and d.client_id = c.id and d.status in ('approved','exported')
         and coalesce(d.data->>'currency','USD') = 'USD' and (d.data->>'invoice_date') >= to_char(date_trunc('month', now()), 'YYYY-MM-DD')) as month_spend,
      (select max(created_at) from tallyhouse.exports e where e.ws = c.ws and e.client_id = c.id) as last_export
    from tallyhouse.clients c where c.ws = ${w} order by review desc, c.name`;
  const [t] = await sql`select count(*) filter (where status in ('needs_review','failed','queued'))::int as review, count(*) filter (where status = 'approved')::int as ready,
      count(*) filter (where source <> 'history' and approved_by = 'Auto-check')::int as auto, count(*) filter (where source <> 'history' and status not in ('queued','processing'))::int as read
    from tallyhouse.documents where ws = ${w}`;
  return (
    <Shell title="All clients">
      <div className="stack">
        <div className="grid4">
          <div className="card stat"><small>Waiting for review</small><b>{t.review}</b><span>across all clients</span></div>
          <div className="card stat"><small>Ready to export</small><b>{t.ready}</b><span>approved, not exported</span></div>
          <div className="card stat"><small>Approved without a person</small><b>{t.read ? `${Math.round((100 * t.auto) / t.read)}%` : "None yet"}</b><span>{t.auto} of {t.read} new documents passed every check</span></div>
          <div className="card stat"><small>Clients</small><b>{rows.length}</b><span>on monthly bookkeeping</span></div>
        </div>
        <div className="card table-card">
          <table className="t">
            <thead><tr><th>Client</th><th className="r">To review</th><th className="r">Ready</th><th className="r">Missing receipts</th><th className="r">Spend this month</th><th>Last export</th></tr></thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id}>
                  <td><Link className="row-link" href={`/c/${c.id}/documents`}>{c.name}</Link><small>{c.industry}, {c.city}. {c.contact}</small></td>
                  <td className="r">{c.review ? <Link href={`/c/${c.id}/documents?tab=review`}><span className="pill p-amber">{c.review}</span></Link> : ""}</td>
                  <td className="r">{c.ready || ""}</td>
                  <td className="r">{c.missing ? <Link href={`/c/${c.id}/bank`}>{c.missing}</Link> : ""}</td>
                  <td className="r">{money(c.month_spend)}</td>
                  <td>{c.last_export ? date(c.last_export) : <span className="muted">Never</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Shell>
  );
}
