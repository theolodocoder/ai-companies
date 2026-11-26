import Link from "next/link";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { AddWaitlist, WaitActions } from "@/components/waitlist-forms";
import { ws, today as getToday } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function Waitlist() {
  const w = await ws();
  const [rows, patients, services, clinicians, [s]] = await Promise.all([
    sql`select wl.*, p.name, p.phone, sv.name as service, c.name as clinician from fernhill.waitlist wl join fernhill.patients p on p.ws = wl.ws and p.id = wl.patient_id
        join fernhill.services sv on sv.ws = wl.ws and sv.id = wl.service_id left join fernhill.clinicians c on c.ws = wl.ws and c.id = wl.clinician_id
        where wl.ws = ${w} and wl.status in ('waiting','offered') order by wl.created_at`,
    sql`select id, name from fernhill.patients where ws = ${w} order by name`,
    sql`select id, name from fernhill.services where ws = ${w} order by name`,
    sql`select id, name from fernhill.clinicians where ws = ${w} order by name`,
    sql`select waitlist_offers from fernhill.workspaces where id = ${w}`,
  ]);
  const fmt = (d: string | Date) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  return (
    <Shell title="Waitlist">
      <div className="grid2" style={{ gridTemplateColumns: "minmax(0, 1.7fr) minmax(0, 1fr)", alignItems: "start" }}>
        <div className="stack">
          <p className="muted" style={{ margin: 0, maxWidth: "75ch" }}>
            {s.waitlist_offers
              ? "When an appointment is cancelled, the first person here it suits (same service, the clinician they asked for, inside their dates, morning or afternoon) gets a text or email offering the slot."
              : "Automatic offers are off. Turn them on in Clinic settings."}
          </p>
          <div className="card table-card">
            <table className="t">
              <thead><tr><th>Patient</th><th>Wants</th><th>Between</th><th>Status</th><th /></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td><Link className="row-link" href={`/patients/${r.patient_id}`}>{r.name}</Link><small>{r.phone}</small></td>
                    <td>{r.service}<small>{r.clinician ?? "Any clinician"}, {r.preferred === "any" ? "any time" : r.preferred}{r.notes ? `. ${r.notes}` : ""}</small></td>
                    <td className="nowrap">{fmt(r.earliest)} to {fmt(r.latest)}</td>
                    <td>{r.status === "offered" ? <><span className="pill p-violet">Offered</span><small>{r.offer}</small></> : <span className="pill p-grey">Waiting</span>}</td>
                    <td className="r"><WaitActions id={r.id} status={r.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && <p className="empty">Nobody is waiting.</p>}
          </div>
        </div>
        <div className="card card-b" style={{ paddingTop: 16 }}>
          <b style={{ display: "block", marginBottom: 12 }}>Add someone</b>
          <AddWaitlist patients={patients as never} services={services as never} clinicians={clinicians as never} today={await getToday()} />
        </div>
      </div>
    </Shell>
  );
}
