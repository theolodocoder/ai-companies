import { sql } from "@ai/core/db";
import { ws } from "@/lib/session";
import { money } from "@/lib/format";

export async function SpendReport({ client }: { client: string }) {
  const w = await ws();
  const [byCat, byMonth, aging, top] = await Promise.all([
    sql`select data->>'category' as category, sum((data->>'total')::numeric)::float as total from tallyhouse.documents
      where ws = ${w} and client_id = ${client} and status in ('approved','exported') and coalesce(data->>'currency','USD') = 'USD' group by 1 order by 2 desc`,
    sql`select to_char(m, 'Mon') as label, coalesce(sum((d.data->>'total')::numeric), 0)::float as total
      from generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month') m
      left join tallyhouse.documents d on d.ws = ${w} and d.client_id = ${client} and d.status in ('approved','exported') and coalesce(d.data->>'currency','USD') = 'USD'
        and d.data->>'invoice_date' >= to_char(m, 'YYYY-MM-DD') and d.data->>'invoice_date' < to_char(m + interval '1 month', 'YYYY-MM-DD')
      group by m order by m`,
    sql`select case when (data->>'due_date')::date < current_date then 'Overdue' when (data->>'due_date')::date < current_date + 8 then 'Due in 7 days' else 'Later' end as bucket,
        count(*)::int as n, sum((data->>'total')::numeric)::float as total
      from tallyhouse.documents d where ws = ${w} and client_id = ${client} and status in ('approved','exported','needs_review') and data->>'due_date' is not null
        and coalesce(data->>'currency','USD') = 'USD' and not exists (select 1 from tallyhouse.transactions t where t.ws = d.ws and t.document_id = d.id) group by 1`,
    sql`select data->>'vendor_name' as vendor, sum((data->>'total')::numeric)::float as total from tallyhouse.documents
      where ws = ${w} and client_id = ${client} and status in ('approved','exported') and coalesce(data->>'currency','USD') = 'USD' group by 1 order by 2 desc limit 5`,
  ]);
  const max = Math.max(1, ...byCat.map((c) => c.total));
  const maxM = Math.max(1, ...byMonth.map((m) => m.total));
  return (
    <div className="stack">
      <div className="grid3">
        {["Overdue", "Due in 7 days", "Later"].map((b) => {
          const a = aging.find((x) => x.bucket === b);
          return <div key={b} className="card stat"><small>Unpaid bills, {b.toLowerCase()}</small><b style={b === "Overdue" && a ? { color: "var(--red)" } : undefined}>{money(a?.total ?? 0)}</b><span>{a?.n ?? 0} bills</span></div>;
        })}
      </div>
      <div className="grid2" style={{ alignItems: "start" }}>
        <div className="card card-b" style={{ paddingTop: 16 }}>
          <b style={{ display: "block", marginBottom: 12 }}>Spend by category</b>
          <div className="chart">
            {byCat.map((c) => (
              <div key={c.category} className="row"><span>{c.category}</span><span className="bar"><b style={{ width: `${(100 * c.total) / max}%` }} /></span><span className="r">{money(c.total)}</span></div>
            ))}
          </div>
        </div>
        <div className="stack">
          <div className="card card-b" style={{ paddingTop: 16 }}>
            <b style={{ display: "block" }}>Spend by month</b>
            <div className="months">
              {byMonth.map((m) => (
                <div key={m.label} title={money(m.total)}><span className="small">{m.total ? money(m.total).replace(/\.\d\d$/, "") : ""}</span><i style={{ height: `${Math.max(2, (110 * m.total) / maxM)}px` }} />{m.label}</div>
              ))}
            </div>
          </div>
          <div className="card table-card">
            <div className="card-h"><h2>Top vendors</h2></div>
            <table className="t"><tbody>{top.map((t) => <tr key={t.vendor}><td>{t.vendor}</td><td className="r">{money(t.total)}</td></tr>)}</tbody></table>
          </div>
        </div>
      </div>
    </div>
  );
}
