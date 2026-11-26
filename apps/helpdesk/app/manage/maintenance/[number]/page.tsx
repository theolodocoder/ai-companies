import { notFound } from "next/navigation";
import { Sparkles } from "lucide-react";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { Timeline } from "@/components/timeline";
import { UpdateForm, RetriageButton } from "@/components/manage-request";
import { ws } from "@/lib/session";
import { TRADE_LABEL, type Triage } from "@/lib/triage";
import { CATEGORY, STATUS, URGENCY, when, deadline } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function ManageRequest({ params }: { params: Promise<{ number: string }> }) {
  const w = await ws();
  const [m] = await sql`select m.*, p.name, p.phone, p.email from larkspur.maintenance m join larkspur.people p on p.ws = m.ws and p.id = m.resident_id
    where m.ws = ${w} and m.number = ${Number((await params).number) || 0}`;
  if (!m) notFound();
  const notes = await sql`select at, actor, body, internal from larkspur.maintenance_notes where ws = ${w} and request_id = ${m.id} order by at`;
  const t = m.triage as Triage | null;
  return (
    <Shell title={<><a href="/manage/maintenance">Maintenance</a> / #{m.number}</>}>
      <div className="grid2" style={{ gridTemplateColumns: "minmax(0, 1.3fr) minmax(0, 1fr)", alignItems: "start" }}>
        <div className="stack">
          <div className="card card-b" style={{ paddingTop: 18 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 6 }}>
              <h2 style={{ margin: 0, fontSize: 19 }}>{m.title}</h2>
              <span className={`pill ${URGENCY[m.urgency][1]}`}>{URGENCY[m.urgency][0]}</span>
              <span className={`pill ${STATUS[m.status][1]}`}>{STATUS[m.status][0]}</span>
            </div>
            <p className="muted small" style={{ margin: "0 0 12px" }}>
              {m.name}, unit {m.unit_id}, {m.phone}. Submitted {when(m.created_at)}. {m.entry_ok ? "OK to enter." : "Call before entering."}
            </p>
            <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{m.description}</p>
          </div>

          {t ? (
            <div className="triage">
              <div className="triage-h">
                <Sparkles size={15} aria-hidden /> AI triage
                <span className="muted small" style={{ fontWeight: 400, marginLeft: "auto" }}>
                  {t.model}, {(t.ms / 1000).toFixed(1)} s
                </span>
              </div>
              <dl className="dl">
                <dt>Urgency</dt>
                <dd>
                  {t.urgency}, respond {deadline(m.respond_by)}
                </dd>
                <dt>Type</dt>
                <dd>{CATEGORY[t.category]}</dd>
                <dt>Send</dt>
                <dd>{TRADE_LABEL[t.trade]}</dd>
                <dt>Why</dt>
                <dd style={{ fontWeight: 400 }}>{t.reason}</dd>
                {t.first_steps.length > 0 && (
                  <>
                    <dt>Told the resident</dt>
                    <dd style={{ fontWeight: 400 }}>{t.first_steps.join(" ")}</dd>
                  </>
                )}
              </dl>
              {t.citations.map((c, i) => (
                <a key={i} className="src" href={`/manage/knowledge/${c.doc_id}?clause=${encodeURIComponent(c.id)}&q=${encodeURIComponent(c.quote)}`}>
                  <b>
                    {c.doc_title}, section {c.clause}
                  </b>
                  <q>{c.quote}</q>
                </a>
              ))}
              <RetriageButton number={m.number} label="Run triage again" />
            </div>
          ) : (
            <div className="card card-b" style={{ paddingTop: 16, display: "grid", gap: 8 }}>
              <b>Not triaged by AI</b>
              <span className="muted small">Set by staff. You can ask the AI for a second opinion based on the maintenance policy.</span>
              <RetriageButton number={m.number} label="Run AI triage" />
            </div>
          )}

          <div className="card card-b" style={{ paddingTop: 16 }}>
            <b style={{ display: "block", marginBottom: 12 }}>Activity</b>
            {notes.length ? <Timeline notes={notes as never} /> : <p className="muted" style={{ margin: 0 }}>No activity yet.</p>}
          </div>
        </div>
        <div className="card card-b" style={{ paddingTop: 18 }}>
          <b style={{ display: "block", marginBottom: 12 }}>Update request</b>
          <UpdateForm key={new Date(m.updated_at).toISOString()} m={{ number: m.number, status: m.status, urgency: m.urgency, category: m.category, assigned_to: m.assigned_to, visit_window: m.visit_window }} suggested={t ? TRADE_LABEL[t.trade] : undefined} />
        </div>
      </div>
    </Shell>
  );
}
