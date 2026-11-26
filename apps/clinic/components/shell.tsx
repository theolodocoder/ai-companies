import { sql } from "@ai/core/db";
import { STAFF, ws as getWs } from "@/lib/session";
import { Nav } from "./nav";
import { ResetButton } from "./reset-button";

export const Fern = ({ size = 30 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
    <rect width="32" height="32" rx="8" fill="#3d2c47" />
    <path d="M16 27V7" stroke="#e7b9da" strokeWidth="1.8" strokeLinecap="round" />
    <path d="M16 10c-3-1-5-.5-7 1 2 1 4 1.2 7 0zm0 5c-3.5-1-6-.5-8.5 1.3 2.5 1.2 5 1.2 8.5-.2zm0 5c-3-1-5-.5-7 1 2 1 4 1.2 7 0zM16 10c3-1 5-.5 7 1-2 1-4 1.2-7 0zm0 5c3.5-1 6-.5 8.5 1.3-2.5 1.2-5 1.2-8.5-.2zm0 5c3-1 5-.5 7 1-2 1-4 1.2-7 0z" fill="#e7b9da" />
  </svg>
);

export async function Shell({ title, actions, children }: { title: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode }) {
  const w = await getWs();
  const [c] = await sql`select (select count(*)::int from fernhill.waitlist where ws = ${w} and status in ('waiting','offered')) as waiting,
      (select count(*)::int from fernhill.mcp_log where ws = ${w} and at > now() - interval '1 day') as calls`;
  return (
    <div className="app">
      <aside className="side">
        <div className="org">
          <Fern />
          <span>
            <b>Fernhill</b>
            <small>Pearl District clinic</small>
          </span>
        </div>
        <Nav
          items={[
            { href: "/schedule", label: "Schedule", icon: "calendar" },
            { href: "/patients", label: "Patients", icon: "users" },
            { href: "/waitlist", label: "Waitlist", icon: "list", count: c.waiting },
            { href: "/messages", label: "Messages", icon: "message" },
            { href: "/reports", label: "Reports", icon: "chart" },
            { href: "/integrations", label: "AI assistants (MCP)", icon: "plug", count: c.calls, group: "Settings" },
            { href: "/settings", label: "Clinic settings", icon: "settings", group: "Settings" },
            { href: "/book", label: "Online booking page", icon: "globe", group: "Settings" },
          ]}
        />
        <div className="side-foot">
          <p className="fiction">Fernhill Physiotherapy is a fictional clinic. Portfolio project by Promise Okafor, with sample data.</p>
          <ResetButton />
          <div className="acct">
            <div className="acct-btn" style={{ cursor: "default" }}>
              <span className="av" style={{ background: "var(--steel-2)", color: "var(--blush)" }}>AL</span>
              <span>
                <b>{STAFF.name}</b>
                <small>{STAFF.detail}</small>
              </span>
            </div>
          </div>
        </div>
      </aside>
      <div className="main">
        <header className="bar">
          <h1>{title}</h1>
          <span className="test" title="Everything in this workspace is sample data">Test data</span>
          <div className="bar-right">{actions}</div>
        </header>
        <div className="content">{children}</div>
      </div>
    </div>
  );
}
