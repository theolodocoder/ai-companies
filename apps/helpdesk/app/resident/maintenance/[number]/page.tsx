import { notFound } from "next/navigation";
import { Phone } from "lucide-react";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { Timeline } from "@/components/timeline";
import { ws } from "@/lib/session";
import type { Triage } from "@/lib/triage";
import { CATEGORY, STATUS, URGENCY, when } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Request({ params }: { params: Promise<{ number: string }> }) {
  const w = await ws();
  const [m] = await sql`select * from larkspur.maintenance where ws = ${w} and resident_id = 'R-MAYA' and number = ${Number((await params).number) || 0}`;
  if (!m) notFound();
  const notes = await sql`select at, actor, body, internal from larkspur.maintenance_notes where ws = ${w} and request_id = ${m.id} and not internal order by at`;
  const t = m.triage as Triage | null;
  const reviewing = !t && m.status === "new" && m.urgency !== "emergency";
  return (
    <Shell title={<><a href="/resident/maintenance">Maintenance</a> / #{m.number}</>}>
      <div className="grid2" style={{ gridTemplateColumns: "minmax(0, 1.4fr) minmax(0, 1fr)", alignItems: "start" }}>
        <div className="stack">
          {m.urgency === "emergency" && m.status !== "done" && (
            <div className="emergency" role="alert">
              <b>This is an emergency. Call (555) 014-2290 now.</b>
              <span>Our emergency line answers 24/7 and a technician responds within 4 hours. For gas or fire, leave the building and call 911 first.</span>
            </div>
          )}
          <div className="card card-b" style={{ paddingTop: 18 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 6 }}>
              <h2 style={{ margin: 0, fontSize: 19 }}>{m.title}</h2>
              <span className={`pill ${STATUS[m.status][1]}`}>{STATUS[m.status][0]}</span>
            </div>
            <p className="muted small" style={{ margin: "0 0 12px" }}>
              #{m.number}, submitted {when(m.created_at)}
            </p>
            <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{m.description}</p>
          </div>
          {t && t.first_steps.length > 0 && m.status !== "done" && (
            <div className="card card-b" style={{ paddingTop: 16 }}>
              <b style={{ display: "block", marginBottom: 8 }}>While you wait</b>
              <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 4 }}>
                {t.first_steps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="card card-b" style={{ paddingTop: 16 }}>
            <b style={{ display: "block", marginBottom: 12 }}>Updates</b>
            {notes.length ? <Timeline notes={notes as never} /> : <p className="muted" style={{ margin: 0 }}>We&apos;ve received your request and will update you here.</p>}
          </div>
        </div>
        <div className="stack">
          <div className="card card-b" style={{ paddingTop: 16 }}>
            <dl className="dl">
              <dt>Type</dt>
              <dd>{reviewing ? "Being reviewed" : CATEGORY[m.category]}</dd>
              <dt>Urgency</dt>
              <dd>{reviewing ? <span className="pill p-blue">Being reviewed</span> : <span className={`pill ${URGENCY[m.urgency][1]}`}>{URGENCY[m.urgency][0]}</span>}</dd>
              <dt>Respond by</dt>
              <dd>{m.respond_by ? when(m.respond_by) : "Being reviewed"}</dd>
              <dt>Visit</dt>
              <dd>{m.visit_window ?? "Not scheduled yet"}</dd>
              <dt>Entry</dt>
              <dd>{m.entry_ok ? "OK to enter if I'm out" : "Call me first"}</dd>
            </dl>
          </div>
          {t && t.citations.length > 0 && (
            <div className="card card-b" style={{ paddingTop: 16 }}>
              <b style={{ display: "block", marginBottom: 8 }}>Why it&apos;s {m.urgency}</b>
              <div className="srcs">
                {t.citations.map((c, i) => (
                  <a key={i} className="src" href={`/resident/documents/${c.doc_id}?clause=${encodeURIComponent(c.id)}&q=${encodeURIComponent(c.quote)}`}>
                    <b>
                      {c.doc_title}, section {c.clause}
                    </b>
                    <q>{c.quote}</q>
                  </a>
                ))}
              </div>
            </div>
          )}
          <div className="card card-b" style={{ paddingTop: 16, display: "flex", gap: 10, alignItems: "center" }}>
            <Phone size={16} aria-hidden />
            <span className="small">
              Questions about this request? Call the leasing office at <b>(555) 014-2200</b>.
            </span>
          </div>
        </div>
      </div>
    </Shell>
  );
}
