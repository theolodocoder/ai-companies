import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { ws } from "@/lib/session";
import { CATEGORY, STATUS, URGENCY, dayYear } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function OwnerMaintenance() {
  const rows = await sql`select m.number, m.title, m.category, m.urgency, m.status, m.unit_id, m.created_at, m.assigned_to, pr.name as property
    from larkspur.maintenance m join larkspur.units u on u.ws = m.ws and u.id = m.unit_id join larkspur.properties pr on pr.ws = u.ws and pr.id = u.property_id
    where m.ws = ${await ws()} and pr.owner_id = 'O-1' order by m.created_at desc`;
  return (
    <Shell title="Maintenance">
      <div className="card table-card">
        <table className="t">
          <thead>
            <tr>
              <th>Request</th>
              <th>Building</th>
              <th>Type</th>
              <th>Urgency</th>
              <th>Submitted</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.number}>
                <td>
                  <b style={{ fontWeight: 600 }}>{r.title}</b>
                  <small>
                    #{r.number}
                    {r.assigned_to ? `, ${r.assigned_to}` : ""}
                  </small>
                </td>
                <td>
                  {r.property}
                  <small>{r.unit_id.replace(/^\w+-/, "Unit ")}</small>
                </td>
                <td>{CATEGORY[r.category]}</td>
                <td>
                  <span className={`pill ${URGENCY[r.urgency][1]}`}>{URGENCY[r.urgency][0]}</span>
                </td>
                <td className="nowrap">{dayYear(r.created_at)}</td>
                <td>
                  <span className={`pill ${STATUS[r.status][1]}`}>{STATUS[r.status][0]}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="empty">No requests at your buildings.</p>}
      </div>
    </Shell>
  );
}
