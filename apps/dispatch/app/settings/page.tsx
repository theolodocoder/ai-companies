import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { AgentSettings, PolicyEditor } from "@/components/settings-forms";
import { ws } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function Settings() {
  const w = await ws();
  const [[s], policies, [stats]] = await Promise.all([
    sql`select * from kestrel.workspaces where id = ${w}`,
    sql`select * from kestrel.policies where ws = ${w} order by title`,
    sql`select count(*) filter (where status in ('approved','auto'))::int as ok, count(*) filter (where status = 'approved' and edited)::int as edited,
          count(*) filter (where status = 'rejected' and decided_by not like 'System%')::int as rejected from kestrel.actions where ws = ${w}`,
  ]);
  const decided = stats.ok + stats.rejected;
  return (
    <Shell title="Agent and policies">
      <div className="grid2" style={{ alignItems: "start" }}>
        <div className="stack">
          <div className="grid3">
            <div className="card stat"><small>Approved as drafted</small><b>{decided ? `${Math.round((100 * (stats.ok - stats.edited)) / decided)}%` : "None yet"}</b><span>{stats.ok - stats.edited} of {decided}</span></div>
            <div className="card stat"><small>Edited, then approved</small><b>{stats.edited}</b><span>changes before sending</span></div>
            <div className="card stat"><small>Rejected</small><b>{stats.rejected}</b><span>by a person</span></div>
          </div>
          <div className="card card-b" style={{ paddingTop: 16 }}>
            <b style={{ display: "block", marginBottom: 12 }}>What the agent may do on its own</b>
            <AgentSettings autonomy={s.autonomy} autoDraft={s.auto_draft} target={s.reply_target_minutes} />
          </div>
        </div>
        <div className="card">
          <div className="card-h">
            <h2>Policies the agent follows</h2>
          </div>
          <p className="muted small" style={{ margin: "0 18px 12px" }}>The agent reads these before answering about each topic, and quotes them to customers. Edits apply from the next run.</p>
          {policies.map((p) => (
            <PolicyEditor key={p.topic} topic={p.topic} title={p.title} body={p.body} />
          ))}
        </div>
      </div>
    </Shell>
  );
}
