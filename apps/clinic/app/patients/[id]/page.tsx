import Link from "next/link";
import { notFound } from "next/navigation";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { Notes } from "@/components/notes";
import { ws } from "@/lib/session";
import { STATUS, CHANNEL, when, usd } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Patient({ params }: { params: Promise<{ id: string }> }) {
  const w = await ws();
  const [p] = await sql`select *, to_char(dob, 'Mon DD, YYYY') as born, date_part('year', age(dob))::int as age from fernhill.patients where ws = ${w} and id = ${(await params).id}`;
  if (!p) notFound();
  const [visits, msgs, wait] = await Promise.all([
    sql`select a.*, s.name as service, c.name as clinician from fernhill.appointments a join fernhill.services s on s.ws = a.ws and s.id = a.service_id
        join fernhill.clinicians c on c.ws = a.ws and c.id = a.clinician_id where a.ws = ${w} and a.patient_id = ${p.id} order by a.starts_at desc`,
    sql`select * from fernhill.messages where ws = ${w} and patient_id = ${p.id} order by send_at desc limit 8`,
    sql`select wl.*, s.name as service from fernhill.waitlist wl join fernhill.services s on s.ws = wl.ws and s.id = wl.service_id where wl.ws = ${w} and wl.patient_id = ${p.id} and wl.status in ('waiting','offered')`,
  ]);
  const completed = visits.filter((v) => v.status === "completed");
  return (
    <Shell title={<><Link href="/patients">Patients</Link> / {p.name}</>} actions={<Link className="btn primary" href="/schedule/book">Book</Link>}>
      <div className="grid2" style={{ gridTemplateColumns: "minmax(0, 1.5fr) minmax(0, 1fr)", alignItems: "start" }}>
        <div className="stack">
          <div className="grid3">
            <div className="card stat"><small>Visits</small><b>{completed.length}</b><span>{usd(completed.reduce((s, v) => s + v.price_usd, 0))} billed</span></div>
            <div className="card stat"><small>No-shows</small><b>{visits.filter((v) => v.status === "no_show").length}</b><span>of {visits.filter((v) => v.starts_at < new Date()).length} past bookings</span></div>
            <div className="card stat"><small>Next visit</small><b style={{ fontSize: 16 }}>{visits.filter((v) => v.status === "booked").at(-1) ? when(visits.filter((v) => v.status === "booked").at(-1)!.starts_at) : "Not booked"}</b></div>
          </div>
          <div className="card table-card">
            <div className="card-h"><h2>Appointments</h2></div>
            <table className="t">
              <tbody>
                {visits.map((v) => (
                  <tr key={v.id}>
                    <td className="nowrap"><Link className="row-link" href={`/schedule?date=${new Date(v.starts_at).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" })}&a=${v.id}`}>{when(v.starts_at)}</Link></td>
                    <td>{v.service}<small>{v.clinician}</small></td>
                    <td className="small">{CHANNEL[v.channel]}</td>
                    <td className="r"><span className={`pill ${STATUS[v.status][1]}`}>{STATUS[v.status][0]}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="stack">
          <div className="card card-b" style={{ paddingTop: 16 }}>
            <dl className="kv">
              <dt>Patient ID</dt><dd>{p.id}</dd>
              <dt>Born</dt><dd>{p.born} ({p.age})</dd>
              <dt>Phone</dt><dd>{p.phone}</dd>
              <dt>Email</dt><dd>{p.email ?? "None"}</dd>
            </dl>
          </div>
          <div className="card card-b" style={{ paddingTop: 16 }}><b style={{ display: "block", marginBottom: 8 }}>Notes</b><Notes id={p.id} notes={p.notes} /></div>
          {wait.length > 0 && (
            <div className="card card-b" style={{ paddingTop: 16 }}>
              <b style={{ display: "block", marginBottom: 8 }}>On the waitlist</b>
              {wait.map((x) => <p key={x.id} className="small" style={{ margin: "0 0 4px" }}>{x.service}, {x.status === "offered" ? `offered ${x.offer}` : `waiting (${x.preferred})`}</p>)}
            </div>
          )}
          <div className="card table-card">
            <div className="card-h"><h2>Messages</h2></div>
            <table className="t"><tbody>{msgs.map((m) => <tr key={m.id}><td className="small">{m.body}<small>{m.kind.replace("_", " ")}, {m.channel}, {m.status} {when(m.send_at)}</small></td></tr>)}</tbody></table>
            {!msgs.length && <p className="empty">No messages.</p>}
          </div>
        </div>
      </div>
    </Shell>
  );
}
