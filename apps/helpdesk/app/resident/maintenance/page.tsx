import Link from "next/link";
import { Plus } from "lucide-react";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { ws } from "@/lib/session";
import { CATEGORY, STATUS, URGENCY, dayYear } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function ResidentMaintenance() {
  const rows = await sql`select number, title, category, urgency, status, created_at, visit_window from larkspur.maintenance where ws = ${await ws()} and resident_id = 'R-MAYA' order by created_at desc`;
  return (
    <Shell
      title="Maintenance"
      actions={
        <Link className="btn primary" href="/resident/maintenance/new">
          <Plus size={15} aria-hidden /> New request
        </Link>
      }
    >
      <div className="notice" style={{ marginBottom: 16 }}>
        Water leaking, no heat, a gas smell or no power? That&apos;s an emergency. Call <b>(555) 014-2290</b> any time. For gas or fire, leave and call 911 first.
      </div>
      <div className="card table-card">
        <table className="t">
          <thead>
            <tr>
              <th>Request</th>
              <th>Type</th>
              <th>Urgency</th>
              <th>Submitted</th>
              <th>Visit</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.number}>
                <td>
                  <Link className="row-link" href={`/resident/maintenance/${r.number}`}>
                    {r.title}
                  </Link>
                  <small>#{r.number}</small>
                </td>
                <td>{CATEGORY[r.category]}</td>
                <td>
                  <span className={`pill ${URGENCY[r.urgency][1]}`}>{URGENCY[r.urgency][0]}</span>
                </td>
                <td className="nowrap">{dayYear(r.created_at)}</td>
                <td>{r.visit_window ?? <span className="muted">Not scheduled</span>}</td>
                <td>
                  <span className={`pill ${STATUS[r.status][1]}`}>{STATUS[r.status][0]}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="empty">No requests yet.</p>}
      </div>
    </Shell>
  );
}
