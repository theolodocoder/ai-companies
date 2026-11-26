import Link from "next/link";
import { Sparkles } from "lucide-react";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { ws } from "@/lib/session";
import { CATEGORY, STATUS, URGENCY, deadline, day } from "@/lib/format";

export const dynamic = "force-dynamic";
const VIEWS = { open: "Open", new: "New", done: "Done", all: "All" } as const;

export default async function Queue({ searchParams }: { searchParams: Promise<{ view?: keyof typeof VIEWS }> }) {
  const view = (await searchParams).view ?? "open";
  const w = await ws();
  const rows = await sql`select m.number, m.title, m.category, m.urgency, m.status, m.unit_id, m.created_at, m.respond_by, m.assigned_to, m.visit_window, m.triage_source, p.name
    from larkspur.maintenance m join larkspur.people p on p.ws = m.ws and p.id = m.resident_id
    where m.ws = ${w} and (${view} = 'all' or (${view} = 'open' and m.status not in ('done','cancelled')) or (${view} = 'new' and m.status = 'new') or (${view} = 'done' and m.status in ('done','cancelled')))
    order by case when m.status in ('done','cancelled') then 1 else 0 end, array_position(array['emergency','urgent','routine'], m.urgency), m.respond_by nulls last, m.created_at desc`;
  return (
    <Shell title="Maintenance">
      <div className="page-head">
        <div className="seg" role="tablist">
          {(Object.keys(VIEWS) as (keyof typeof VIEWS)[]).map((k) => (
            <Link key={k} href={`/manage/maintenance?view=${k}`} className={k === view ? "on" : undefined} role="tab" aria-selected={k === view}>
              {VIEWS[k]}
            </Link>
          ))}
        </div>
        <p className="muted small" style={{ margin: "0 0 0 8px" }}>
          New requests are triaged by AI against the maintenance policy. You can change anything.
        </p>
      </div>
      <div className="card table-card">
        <table className="t">
          <thead>
            <tr>
              <th>Request</th>
              <th>Resident</th>
              <th>Type</th>
              <th>Urgency</th>
              <th>Respond by</th>
              <th>Assigned</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.number}>
                <td>
                  <Link className="row-link" href={`/manage/maintenance/${r.number}`}>
                    {r.title}
                  </Link>
                  <small>
                    #{r.number}, {day(r.created_at)}
                  </small>
                </td>
                <td>
                  {r.name}
                  <small>Unit {r.unit_id}</small>
                </td>
                <td className="nowrap">
                  {CATEGORY[r.category]}
                  {r.triage_source === "ai" && (
                    <small style={{ display: "flex", gap: 4, alignItems: "center", color: "#6b3fb8" }}>
                      <Sparkles size={12} aria-hidden /> AI triage
                    </small>
                  )}
                </td>
                <td>
                  <span className={`pill ${URGENCY[r.urgency][1]}`}>{URGENCY[r.urgency][0]}</span>
                </td>
                <td className="nowrap small" style={{ color: !["done", "cancelled"].includes(r.status) && r.respond_by && new Date(r.respond_by) < new Date() ? "var(--red)" : undefined }}>
                  {["done", "cancelled"].includes(r.status) ? "" : deadline(r.respond_by)}
                </td>
                <td>
                  {r.assigned_to ?? <span className="muted">Unassigned</span>}
                  {r.visit_window && <small>{r.visit_window}</small>}
                </td>
                <td>
                  <span className={`pill ${STATUS[r.status][1]}`}>{STATUS[r.status][0]}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="empty">No requests here.</p>}
      </div>
    </Shell>
  );
}
