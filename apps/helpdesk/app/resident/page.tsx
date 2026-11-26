import Link from "next/link";
import { CreditCard, Droplets, Zap, Flame, Refrigerator, Bug, KeyRound, DoorOpen, Wrench } from "lucide-react";
import { Shell } from "@/components/shell";
import { AskPanel } from "@/components/ask-panel";
import { ws } from "@/lib/session";
import { residentSummary, dueDate } from "@/lib/resident";
import { usd, day, dayYear, STATUS } from "@/lib/format";

export const dynamic = "force-dynamic";
export const ICON: Record<string, typeof Wrench> = { plumbing: Droplets, electrical: Zap, heating_cooling: Flame, appliance: Refrigerator, pest: Bug, locks_access: KeyRound, structural: DoorOpen, other: Wrench };

export default async function ResidentHome() {
  const s = await residentSummary(await ws(), "R-MAYA");
  const due = dueDate();
  const hour = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "America/Los_Angeles" }));
  const open = s.requests.filter((r) => !["done", "cancelled"].includes(r.status));
  return (
    <Shell title="Home">
      <div className="home-grid">
        <div className="stack">
          <div className="page-head">
            <div>
              <h2>Good {hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}, Maya</h2>
              <p>
                {s.balance > 0 ? `${usd(s.balance)} is due ${day(due)}. ` : "You're all paid up. "}
                {s.lease.autopay ? "Autopay is on." : "Autopay is off."} {open.length ? `${open.length} open maintenance request${open.length > 1 ? "s" : ""}.` : ""}
              </p>
            </div>
          </div>
          <div className="grid2">
            <div className="card card-b balance" style={{ paddingTop: 16 }}>
              <span className="muted small">{s.balance > 0 ? `Balance due ${day(due)}` : "Current balance"}</span>
              <b className="amt">{usd(Math.max(s.balance, 0))}</b>
              {s.balance > 0 && (
                <div className="breakdown">
                  {s.charges.map((c, i) => (
                    <span key={i}>
                      <b>{usd(c.amount)}</b>
                      {c.description.replace(/, \w+ \d{4}$/, "")}
                    </span>
                  ))}
                </div>
              )}
              <div className="row-actions">
                <Link className="btn primary" href="/resident/payments#pay" aria-disabled={s.balance <= 0}>
                  <CreditCard size={15} aria-hidden /> Pay rent
                </Link>
                <Link className="btn" href="/resident/payments#autopay">
                  {s.lease.autopay ? "Manage autopay" : "Set up autopay"}
                </Link>
                <Link className="btn ghost" href="/resident/payments">
                  View ledger
                </Link>
              </div>
            </div>
            <div className="card card-b" style={{ paddingTop: 16 }}>
              <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 14 }}>
                <span style={{ width: 52, height: 52, borderRadius: 10, background: "linear-gradient(160deg,#c9d3c0,#8ea08a)" }} aria-hidden />
                <span>
                  <b style={{ fontSize: 15 }}>Apartment {s.lease.label}</b>
                  <span className="muted small" style={{ display: "block" }}>
                    {s.lease.property}, {s.lease.beds} bed, {Number(s.lease.baths)} bath, {s.lease.sqft} sq ft
                  </span>
                </span>
              </div>
              <dl className="dl">
                <dt>Lease</dt>
                <dd>
                  {dayYear(s.lease.starts)} to {dayYear(s.lease.ends)}
                </dd>
                <dt>Monthly rent</dt>
                <dd>{usd(s.lease.rent)}</dd>
                <dt>Deposit held</dt>
                <dd>{usd(s.lease.deposit)}</dd>
                <dt>Pet on file</dt>
                <dd>{s.lease.pet ?? "None"}</dd>
              </dl>
            </div>
          </div>
          <div className="grid2">
            <div className="card">
              <div className="card-h">
                <h2>Maintenance</h2>
                <div className="right">
                  <Link className="btn sm" href="/resident/maintenance/new">
                    New request
                  </Link>
                </div>
              </div>
              {s.requests.slice(0, 4).map((r) => {
                const Icon = ICON[r.category] ?? Wrench;
                return (
                  <Link key={r.number} className="req" href={`/resident/maintenance/${r.number}`}>
                    <span className="ic">
                      <Icon size={16} aria-hidden />
                    </span>
                    <span>
                      <b>{r.title}</b>
                      <span className="muted small">
                        #{r.number}, {r.visit_window ? `visit ${r.visit_window.toLowerCase()}` : `submitted ${day(r.created_at)}`}
                      </span>
                    </span>
                    <span className={`pill ${STATUS[r.status][1]}`}>{STATUS[r.status][0]}</span>
                  </Link>
                );
              })}
              {!s.requests.length && <p className="empty">No requests yet.</p>}
            </div>
            <div className="card table-card">
              <div className="card-h">
                <h2>Recent payments</h2>
                <div className="right">
                  <Link className="btn ghost sm" href="/resident/payments">
                    See all
                  </Link>
                </div>
              </div>
              <table className="t">
                <tbody>
                  {s.payments.map((p, i) => (
                    <tr key={i}>
                      <td className="nowrap">{day(p.on_date)}</td>
                      <td>
                        {p.description}
                        <small>{p.method}</small>
                      </td>
                      <td className="r nowrap">{usd(-p.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        <AskPanel audience="tenant" />
      </div>
    </Shell>
  );
}
