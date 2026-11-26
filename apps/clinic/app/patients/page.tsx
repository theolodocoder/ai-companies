import Link from "next/link";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { ws } from "@/lib/session";
import { day } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Patients({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? "").trim();
  const like = `%${q.toLowerCase()}%`;
  const rows = await sql`select p.*, to_char(p.dob, 'Mon DD, YYYY') as born,
      (select count(*)::int from fernhill.appointments a where a.ws = p.ws and a.patient_id = p.id and a.status = 'completed') as visits,
      (select count(*)::int from fernhill.appointments a where a.ws = p.ws and a.patient_id = p.id and a.status = 'no_show') as noshows,
      (select min(starts_at) from fernhill.appointments a where a.ws = p.ws and a.patient_id = p.id and a.status = 'booked' and a.starts_at > now()) as next,
      (select max(starts_at) from fernhill.appointments a where a.ws = p.ws and a.patient_id = p.id and a.status = 'completed') as last
    from fernhill.patients p where p.ws = ${await ws()} and (${q} = '' or lower(p.name) like ${like} or p.phone like ${like} or lower(p.id) = ${q.toLowerCase()})
    order by p.name`;
  return (
    <Shell title="Patients" actions={<form action="/patients"><input className="search" style={{ width: 260, background: "var(--surface)" }} name="q" defaultValue={q} placeholder="Name, phone or patient ID" aria-label="Search patients" /></form>}>
      <div className="card table-card">
        <table className="t">
          <thead><tr><th>Patient</th><th>Phone</th><th className="r">Visits</th><th className="r">No-shows</th><th>Last visit</th><th>Next visit</th></tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td><Link className="row-link" href={`/patients/${p.id}`}>{p.name}</Link><small>{p.id}, born {p.born}</small></td>
                <td className="nowrap">{p.phone}<small>{p.email}</small></td>
                <td className="r">{p.visits}</td>
                <td className="r" style={{ color: p.noshows ? "var(--red)" : undefined }}>{p.noshows || ""}</td>
                <td className="nowrap">{p.last ? day(p.last) : <span className="muted">None yet</span>}</td>
                <td className="nowrap">{p.next ? day(p.next) : <span className="muted">Not booked</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="empty">No patients match.</p>}
      </div>
    </Shell>
  );
}
