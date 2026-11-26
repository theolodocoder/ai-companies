import { headers } from "next/headers";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { Activity, CopyField, Permissions, ToolRunner, type LogRow } from "@/components/mcp-panel";
import { ws, today as getToday } from "@/lib/session";
import { addDays } from "@/lib/format";

export const dynamic = "force-dynamic";

const TOOLS: [string, string, string][] = [
  ["find_patient", "Search patients by name, phone or email", "read"], ["list_clinicians", "Who works when, and what they offer", "read"], ["list_services", "Appointment types, length and price", "read"],
  ["get_availability", "Open times for a service on a date", "read"], ["list_appointments", "The schedule for a day", "read"], ["create_patient", "Register a new patient", "book"],
  ["book_appointment", "Book, with every clinic rule checked", "book"], ["reschedule_appointment", "Move a booking to a new time", "book"], ["cancel_appointment", "Cancel with a reason, and offer the slot to the waitlist", "cancel"],
];

export default async function Integrations() {
  const w = await ws();
  const [[s], log, clients] = await Promise.all([
    sql`select mcp_permissions from fernhill.workspaces where id = ${w}`,
    sql`select id, at, client, tool, ok, summary from fernhill.mcp_log where ws = ${w} order by id desc limit 30`,
    sql`select client, count(*)::int as n, max(at) as last, count(*) filter (where not ok)::int as refused from fernhill.mcp_log where ws = ${w} group by 1 order by last desc`,
  ]);
  const h = await headers();
  const url = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}/mcp/${w}`;
  const tomorrow = addDays(await getToday(), 1);
  return (
    <Shell title="AI assistants (MCP)">
      <div className="grid2" style={{ gridTemplateColumns: "minmax(0, 1.2fr) minmax(0, 1fr)", alignItems: "start" }}>
        <div className="stack">
          <div className="card card-b" style={{ paddingTop: 16 }}>
            <b style={{ display: "block", marginBottom: 4 }}>Connect Claude or any MCP client</b>
            <p className="muted small" style={{ margin: "0 0 12px" }}>
              This clinic&apos;s schedule as a Model Context Protocol server. Assistants can find patients, check open times and book, and every clinic rule (hours, lunch, double booking, who offers what) is checked by the server, not left to the assistant.
            </p>
            <CopyField label="Your private MCP URL" value={url} />
            <ol className="small" style={{ margin: "0 0 12px", paddingLeft: 18, display: "grid", gap: 4, color: "var(--ink-2)" }}>
              <li>Claude: Settings, Connectors, Add custom connector, paste the URL.</li>
              <li>Claude Desktop config file, or Cursor and others: use the config below (needs Node.js).</li>
            </ol>
            <CopyField multiline label="claude_desktop_config.json" value={JSON.stringify({ mcpServers: { fernhill: { command: "npx", args: ["-y", "mcp-remote", url] } } }, null, 2)} />
          </div>
          <div className="card card-b" style={{ paddingTop: 16 }}>
            <b style={{ display: "block", marginBottom: 10 }}>Try a tool here</b>
            <ToolRunner mcpUrl={url} date={tomorrow} />
          </div>
          <div className="card table-card">
            <div className="card-h"><h2>Tools</h2></div>
            <table className="t"><tbody>{TOOLS.map(([n, d, p]) => <tr key={n}><td><code style={{ fontSize: 12, fontWeight: 600 }}>{n}</code></td><td className="small">{d}</td><td><span className={`pill ${p === "read" ? "p-grey" : p === "book" ? "p-blue" : "p-red"}`}>{p === "read" ? "Reads" : p === "book" ? "Books" : "Cancels"}</span></td></tr>)}</tbody></table>
          </div>
        </div>
        <div className="stack">
          <div className="card card-b" style={{ paddingTop: 16 }}>
            <b style={{ display: "block", marginBottom: 10 }}>What assistants may do</b>
            <Permissions initial={s.mcp_permissions} />
          </div>
          {clients.length > 0 && (
            <div className="card table-card">
              <div className="card-h"><h2>Connected clients</h2></div>
              <table className="t"><tbody>{clients.map((c) => <tr key={c.client}><td><b style={{ fontWeight: 600 }}>{c.client}</b><small>last call {new Date(c.last).toLocaleString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</small></td><td className="r">{c.n} calls{c.refused ? `, ${c.refused} refused` : ""}</td></tr>)}</tbody></table>
            </div>
          )}
          <div className="card card-b" style={{ paddingTop: 16 }}>
            <b style={{ display: "block", marginBottom: 10 }}>Activity</b>
            <Activity initial={log.map((l) => ({ ...l, id: Number(l.id), at: new Date(l.at).toISOString() })) as unknown as LogRow[]} />
          </div>
        </div>
      </div>
    </Shell>
  );
}
