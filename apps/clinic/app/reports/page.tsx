import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { ws } from "@/lib/session";
import { usd, CHANNEL } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Reports() {
  const w = await ws();
  const [[t], byClin, bySvc, byChan] = await Promise.all([
    sql`select count(*) filter (where status = 'completed')::int as done, count(*) filter (where status = 'no_show')::int as noshow, count(*) filter (where status = 'cancelled')::int as cancelled,
          coalesce(sum(price_usd) filter (where status = 'completed'), 0)::int as revenue
        from fernhill.appointments where ws = ${w} and starts_at between now() - interval '28 days' and now()`,
    sql`select c.name, c.days, c.start_hour, c.end_hour,
          coalesce(sum(extract(epoch from a.ends_at - a.starts_at) / 60) filter (where a.status in ('completed','arrived','no_show')), 0)::int as mins
        from fernhill.clinicians c left join fernhill.appointments a on a.ws = c.ws and a.clinician_id = c.id and a.starts_at between now() - interval '28 days' and now()
        where c.ws = ${w} group by c.ws, c.id order by c.name`,
    sql`select s.name, count(a.id)::int as n, coalesce(sum(a.price_usd), 0)::int as revenue from fernhill.services s left join fernhill.appointments a on a.ws = s.ws and a.service_id = s.id
          and a.status = 'completed' and a.starts_at > now() - interval '28 days' where s.ws = ${w} group by s.ws, s.id order by revenue desc`,
    sql`select channel, count(*)::int as n from fernhill.appointments where ws = ${w} and status <> 'cancelled' and starts_at > now() - interval '60 days' group by 1 order by 2 desc`,
  ]);
  const past = t.done + t.noshow;
  const maxRev = Math.max(1, ...bySvc.map((s) => s.revenue));
  const chanTotal = byChan.reduce((s, c) => s + c.n, 0) || 1;
  return (
    <Shell title="Reports">
      <div className="stack">
        <p className="muted small" style={{ margin: 0 }}>Last 28 days.</p>
        <div className="grid4">
          <div className="card stat"><small>Visits completed</small><b>{t.done}</b><span>{t.cancelled} cancelled</span></div>
          <div className="card stat"><small>No-show rate</small><b>{past ? `${Math.round((100 * t.noshow) / past)}%` : "None"}</b><span>{t.noshow} missed visits</span></div>
          <div className="card stat"><small>Billed</small><b>{usd(t.revenue)}</b><span>completed visits</span></div>
          <div className="card stat"><small>Average visit</small><b>{t.done ? usd(Math.round(t.revenue / t.done)) : "None"}</b><span>per completed visit</span></div>
        </div>
        <div className="grid2" style={{ alignItems: "start" }}>
          <div className="card card-b" style={{ paddingTop: 16 }}>
            <b style={{ display: "block", marginBottom: 12 }}>Clinician utilisation</b>
            <div className="bars">
              {byClin.map((c) => {
                const avail = Math.round(c.days.length * 4 * ((c.end_hour - c.start_hour) * 60 - 60));
                const pct = Math.min(100, Math.round((100 * c.mins) / avail));
                return <div key={c.name}><span>{c.name}</span><i><b style={{ width: `${pct}%` }} /></i><span className="r">{pct}%</span></div>;
              })}
            </div>
            <p className="muted small" style={{ margin: "10px 0 0" }}>Booked time out of each clinician&apos;s working hours, lunch excluded.</p>
          </div>
          <div className="card card-b" style={{ paddingTop: 16 }}>
            <b style={{ display: "block", marginBottom: 12 }}>Revenue by service</b>
            <div className="bars">
              {bySvc.map((s) => <div key={s.name}><span>{s.name}</span><i><b style={{ width: `${(100 * s.revenue) / maxRev}%` }} /></i><span className="r">{usd(s.revenue)}</span></div>)}
            </div>
          </div>
        </div>
        <div className="card card-b" style={{ paddingTop: 16 }}>
          <b style={{ display: "block", marginBottom: 12 }}>How appointments were booked, last 60 days and upcoming</b>
          <div className="bars">
            {byChan.map((c) => <div key={c.channel}><span>{CHANNEL[c.channel]}</span><i><b style={{ width: `${(100 * c.n) / chanTotal}%` }} /></i><span className="r">{c.n}</span></div>)}
          </div>
        </div>
      </div>
    </Shell>
  );
}
