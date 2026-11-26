import Link from "next/link";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { ws } from "@/lib/session";
import { usd, ago, deadline, CATEGORY, URGENCY } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const w = await ws();
  const [[occ], [rent], behind, [mt], openList, [qs], unanswered, byCat] = await Promise.all([
    sql`select count(*)::int as units, count(l.id)::int as let from larkspur.units u left join larkspur.leases l on l.ws = u.ws and l.unit_id = u.id where u.ws = ${w}`,
    sql`select coalesce(sum(amount) filter (where kind = 'charge'), 0)::float as billed,
          coalesce(-sum(amount) filter (where kind = 'payment'), 0)::float as collected
        from larkspur.ledger where ws = ${w} and date_trunc('month', on_date) = date_trunc('month', now())`,
    sql`select p.name, p.unit_id, sum(g.amount)::float as owed from larkspur.ledger g join larkspur.people p on p.ws = g.ws and p.id = g.resident_id
        where g.ws = ${w} and g.on_date < date_trunc('month', now()) group by p.name, p.unit_id having sum(g.amount) > 0 order by owed desc`,
    sql`select count(*) filter (where status not in ('done','cancelled'))::int as open,
          count(*) filter (where status not in ('done','cancelled') and urgency = 'emergency')::int as emergency,
          count(*) filter (where status not in ('done','cancelled') and respond_by < now())::int as overdue,
          count(*) filter (where triage_source = 'ai')::int as ai
        from larkspur.maintenance where ws = ${w}`,
    sql`select number, title, urgency, status, unit_id, respond_by, triage_source from larkspur.maintenance where ws = ${w} and status not in ('done','cancelled')
        order by array_position(array['emergency','urgent','routine'], urgency), respond_by nulls last limit 6`,
    sql`select count(*)::int as total, count(*) filter (where status = 'answered')::int as answered, count(*) filter (where feedback = 'wrong')::int as wrong,
          count(*) filter (where channel = 'widget')::int as widget
        from larkspur.questions where ws = ${w} and at > now() - interval '30 days'`,
    sql`select id, question, at from larkspur.questions where ws = ${w} and status = 'abstained' and resolved_by_doc is null order by at desc limit 5`,
    sql`select category, count(*)::int as n from larkspur.maintenance where ws = ${w} and created_at > now() - interval '60 days' group by 1 order by 2 desc`,
  ]);
  const max = Math.max(1, ...byCat.map((c) => c.n));
  const owed = behind.reduce((s, b) => s + b.owed, 0);
  return (
    <Shell title="Dashboard">
      <div className="stack">
        <div className="grid4">
          <div className="card stat">
            <small>Occupancy</small>
            <b>{Math.round((100 * occ.let) / occ.units)}%</b>
            <span>
              {occ.let} of {occ.units} units let
            </span>
          </div>
          <div className="card stat">
            <small>Rent collected this month</small>
            <b>{usd(rent.collected)}</b>
            <span>of {usd(rent.billed)} billed</span>
          </div>
          <div className="card stat">
            <small>Residents behind</small>
            <b>{behind.length}</b>
            <span>{usd(owed)} past due</span>
          </div>
          <div className="card stat">
            <small>Open maintenance</small>
            <b>{mt.open}</b>
            <span>
              {mt.emergency} emergency, {mt.overdue} past response time
            </span>
          </div>
        </div>
        <div className="grid2">
          <div className="card table-card">
            <div className="card-h">
              <h2>Maintenance to act on</h2>
              <div className="right">
                <Link className="btn sm" href="/manage/maintenance">
                  Open queue
                </Link>
              </div>
            </div>
            <table className="t">
              <tbody>
                {openList.map((m) => (
                  <tr key={m.number}>
                    <td>
                      <Link className="row-link" href={`/manage/maintenance/${m.number}`}>
                        {m.title}
                      </Link>
                      <small>
                        #{m.number}, unit {m.unit_id}
                        {m.triage_source === "ai" ? ", triaged by AI" : ""}
                      </small>
                    </td>
                    <td>
                      <span className={`pill ${URGENCY[m.urgency][1]}`}>{URGENCY[m.urgency][0]}</span>
                    </td>
                    <td className="r nowrap small" style={{ color: m.respond_by && new Date(m.respond_by) < new Date() ? "var(--red)" : undefined }}>
                      {deadline(m.respond_by)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!openList.length && <p className="empty">Nothing open.</p>}
          </div>
          <div className="card">
            <div className="card-h">
              <h2>Help desk, last 30 days</h2>
              <div className="right">
                <Link className="btn sm" href="/manage/conversations">
                  Conversations
                </Link>
              </div>
            </div>
            <div className="card-b">
              <div className="grid3" style={{ gap: 10, marginBottom: 14 }}>
                <div>
                  <b style={{ fontSize: 20 }}>{qs.total}</b>
                  <div className="muted small">questions</div>
                </div>
                <div>
                  <b style={{ fontSize: 20 }}>{qs.total ? `${Math.round((100 * qs.answered) / qs.total)}%` : "None yet"}</b>
                  <div className="muted small">answered from documents</div>
                </div>
                <div>
                  <b style={{ fontSize: 20 }}>{qs.wrong}</b>
                  <div className="muted small">marked not right</div>
                </div>
              </div>
              <b className="small" style={{ display: "block", marginBottom: 6 }}>
                Waiting for an answer from the team
              </b>
              {unanswered.length ? (
                <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 4 }}>
                  {unanswered.map((u) => (
                    <li key={u.id}>
                      <Link href="/manage/unanswered">{u.question}</Link> <span className="muted small">{ago(u.at)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted small" style={{ margin: 0 }}>
                  None. Questions the assistant can&apos;t answer from your documents show up here.
                </p>
              )}
            </div>
          </div>
        </div>
        <div className="grid2">
          <div className="card">
            <div className="card-h">
              <h2>Requests by type, last 60 days</h2>
            </div>
            <div className="card-b bars">
              {byCat.map((c) => (
                <div key={c.category}>
                  <span>{CATEGORY[c.category]}</span>
                  <i>
                    <b style={{ width: `${(100 * c.n) / max}%` }} />
                  </i>
                  <span className="r">{c.n}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="card table-card">
            <div className="card-h">
              <h2>Past due</h2>
              <div className="right">
                <Link className="btn sm" href="/manage/residents?filter=behind">
                  Rent roll
                </Link>
              </div>
            </div>
            <table className="t">
              <tbody>
                {behind.slice(0, 6).map((b) => (
                  <tr key={b.unit_id}>
                    <td>
                      {b.name}
                      <small>Unit {b.unit_id}</small>
                    </td>
                    <td className="r" style={{ color: "var(--red)" }}>
                      {usd(b.owed)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!behind.length && <p className="empty">Everyone is paid up.</p>}
          </div>
        </div>
      </div>
    </Shell>
  );
}
