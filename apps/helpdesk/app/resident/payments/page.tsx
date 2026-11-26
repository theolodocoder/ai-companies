import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { PayForm, AutopayToggle } from "@/components/pay-form";
import { ws } from "@/lib/session";
import { residentSummary, dueDate } from "@/lib/resident";
import { usd, dayYear, day } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Payments() {
  const w = await ws();
  const s = await residentSummary(w, "R-MAYA");
  const rows = await sql`select on_date, kind, description, amount::float, method,
      sum(amount) over (order by on_date, id)::float as running
    from larkspur.ledger where ws = ${w} and resident_id = 'R-MAYA' order by on_date desc, id desc`;
  return (
    <Shell title="Payments">
      <div className="grid2" style={{ gridTemplateColumns: "minmax(0,1fr) minmax(0,1.4fr)", alignItems: "start" }}>
        <div className="stack">
          <div className="card card-b" style={{ paddingTop: 16 }}>
            <span className="muted small">{s.balance > 0 ? `Balance due ${day(dueDate())}` : "Current balance"}</span>
            <b style={{ display: "block", fontSize: 32, fontWeight: 650, margin: "2px 0 4px" }}>{usd(Math.max(s.balance, 0))}</b>
            <p className="muted small" style={{ margin: "0 0 16px" }}>
              Rent is due on the 1st. Payments made by 11:59 pm on the 5th are on time. After that a one-time $75 late fee applies.
            </p>
            <PayForm balance={s.balance} />
          </div>
          <div className="card card-b" style={{ paddingTop: 16 }}>
            <AutopayToggle on={s.lease.autopay} />
          </div>
        </div>
        <div className="card table-card">
          <div className="card-h">
            <h2>Ledger</h2>
            <span className="muted small">Lease from {dayYear(s.lease.starts)}</span>
          </div>
          <table className="t">
            <thead>
              <tr>
                <th>Date</th>
                <th>Description</th>
                <th className="r">Charge</th>
                <th className="r">Payment</th>
                <th className="r">Balance</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td className="nowrap">{dayYear(r.on_date)}</td>
                  <td>
                    {r.description}
                    {r.method && <small>{r.method}</small>}
                  </td>
                  <td className="r nowrap">{r.amount > 0 ? usd(r.amount) : ""}</td>
                  <td className="r nowrap" style={{ color: "var(--green)" }}>
                    {r.amount < 0 ? usd(-r.amount) : ""}
                  </td>
                  <td className="r nowrap">{usd(r.running)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Shell>
  );
}
