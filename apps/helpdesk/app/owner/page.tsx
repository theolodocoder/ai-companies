import Link from "next/link";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { AskPanel } from "@/components/ask-panel";
import { ws } from "@/lib/session";
import { usd, STATUS } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function OwnerHome() {
  const w = await ws();
  const [props, [last], open] = await Promise.all([
    sql`select pr.*, count(u.id)::int as units, count(l.id)::int as let, coalesce(sum(u.rent) filter (where l.id is not null), 0)::float as rent_roll
        from larkspur.properties pr join larkspur.units u on u.ws = pr.ws and u.property_id = pr.id
        left join larkspur.leases l on l.ws = u.ws and l.unit_id = u.id
        where pr.ws = ${w} and pr.owner_id = 'O-1' group by pr.ws, pr.id order by pr.name`,
    sql`select month, sum(payout)::float as payout, sum(rent_collected)::float as rent from larkspur.owner_statements where ws = ${w} group by month order by month desc limit 1`,
    sql`select m.number, m.title, m.status, m.unit_id, pr.name as property from larkspur.maintenance m join larkspur.units u on u.ws = m.ws and u.id = m.unit_id
        join larkspur.properties pr on pr.ws = u.ws and pr.id = u.property_id
        where m.ws = ${w} and pr.owner_id = 'O-1' and m.status not in ('done','cancelled') order by m.created_at desc`,
  ]);
  const next12 = (() => {
    const d = new Date();
    const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + (d.getUTCDate() >= 12 ? 1 : 0), 12));
    return t.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
  })();
  return (
    <Shell title="Overview">
      <div className="home-grid">
        <div className="stack">
          <div className="page-head">
            <div>
              <h2>Hello, Daniel</h2>
              <p>Your next payout goes out on {next12}. Payouts are sent on the 12th of each month (management agreement, section 3).</p>
            </div>
          </div>
          <div className="grid3">
            <div className="card stat">
              <small>Last payout</small>
              <b>{last ? usd(last.payout) : usd(0)}</b>
              <span>{last ? new Date(last.month).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }) : ""}</span>
            </div>
            <div className="card stat">
              <small>Rent roll</small>
              <b>{usd(props.reduce((s, p) => s + p.rent_roll, 0))}</b>
              <span>per month, let units</span>
            </div>
            <div className="card stat">
              <small>Occupancy</small>
              <b>
                {props.reduce((s, p) => s + p.let, 0)} of {props.reduce((s, p) => s + p.units, 0)}
              </b>
              <span>units let</span>
            </div>
          </div>
          {props.map((p) => (
            <div key={p.id} className="card card-b" style={{ paddingTop: 16 }}>
              <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
                <span style={{ width: 56, height: 56, borderRadius: 10, background: p.id === "AC" ? "linear-gradient(160deg,#d8c9b6,#a68f73)" : "linear-gradient(160deg,#b9c6d6,#7f93ab)" }} aria-hidden />
                <span style={{ flex: 1 }}>
                  <b style={{ fontSize: 15 }}>{p.name}</b>
                  <span className="muted small" style={{ display: "block" }}>
                    {p.address}, {p.city}. Built {p.year_built}.
                  </span>
                </span>
                <span className="r">
                  <b>
                    {p.let} of {p.units} let
                  </b>
                  <span className="muted small" style={{ display: "block" }}>
                    {usd(p.rent_roll)} a month
                  </span>
                </span>
              </div>
            </div>
          ))}
          <div className="card">
            <div className="card-h">
              <h2>Open maintenance at your buildings</h2>
              <div className="right">
                <Link className="btn sm" href="/owner/maintenance">
                  All requests
                </Link>
              </div>
            </div>
            {open.map((m) => (
              <div key={m.number} className="req">
                <span style={{ flex: 1 }}>
                  <b>{m.title}</b>
                  <span className="muted small">
                    {m.property}, {m.unit_id.replace(/^\w+-/, "Unit ")}, #{m.number}
                  </span>
                </span>
                <span className={`pill ${STATUS[m.status][1]}`}>{STATUS[m.status][0]}</span>
              </div>
            ))}
            {!open.length && <p className="empty">Nothing open.</p>}
          </div>
        </div>
        <AskPanel audience="owner" />
      </div>
    </Shell>
  );
}
