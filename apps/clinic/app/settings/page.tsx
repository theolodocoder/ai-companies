import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { ClinicSettings } from "@/components/clinic-settings";
import { ws } from "@/lib/session";

export const dynamic = "force-dynamic";
const DAY = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const hour = (h: number) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;

export default async function Settings() {
  const w = await ws();
  const [[s], clinicians, services] = await Promise.all([
    sql`select * from fernhill.workspaces where id = ${w}`,
    sql`select * from fernhill.clinicians where ws = ${w} order by name`,
    sql`select * from fernhill.services where ws = ${w} order by minutes desc`,
  ]);
  const names = Object.fromEntries(clinicians.map((c) => [c.id, c.name.split(" ")[0]]));
  return (
    <Shell title="Clinic settings">
      <div className="grid2" style={{ alignItems: "start" }}>
        <div className="stack">
          <div className="card card-b" style={{ paddingTop: 16 }}><b style={{ display: "block", marginBottom: 12 }}>Automation</b><ClinicSettings hours={s.reminder_hours} offers={s.waitlist_offers} /></div>
          <div className="card card-b small" style={{ paddingTop: 16 }}>
            <b style={{ display: "block", marginBottom: 6, fontSize: 14 }}>Booking rules</b>
            Open Monday to Saturday. Closed for lunch 12 pm to 1 pm. Appointments start on the quarter hour, at least 30 minutes ahead and at most 60 days out. A clinician or patient can&apos;t be double booked. These rules apply to the front desk, online booking and AI assistants alike.
          </div>
        </div>
        <div className="stack">
          <div className="card table-card">
            <div className="card-h"><h2>Clinicians</h2></div>
            <table className="t"><tbody>{clinicians.map((c) => <tr key={c.id}><td><b style={{ fontWeight: 600 }}>{c.name}, {c.title}</b><small>{c.focus}</small></td><td className="small">{c.days.map((d: number) => DAY[d]).join(", ")}<small>{hour(c.start_hour)} to {hour(c.end_hour)}</small></td></tr>)}</tbody></table>
          </div>
          <div className="card table-card">
            <div className="card-h"><h2>Services</h2></div>
            <table className="t"><tbody>{services.map((v) => <tr key={v.id}><td><b style={{ fontWeight: 600 }}>{v.name}</b><small>{v.clinicians.map((c: string) => names[c]).join(", ")}</small></td><td>{v.minutes} min</td><td className="r">${v.price_usd}</td></tr>)}</tbody></table>
          </div>
        </div>
      </div>
    </Shell>
  );
}
