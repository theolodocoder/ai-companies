import { Search } from "lucide-react";
import { sql } from "@ai/core/db";
import { PERSONA, role as getRole, ws as getWs, type Role } from "@/lib/session";
import { AccountMenu } from "./account-menu";
import { Nav, type NavItem } from "./nav";
import { ResetButton } from "./reset-button";

export const Mark = ({ size = 30 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
    <rect width="32" height="32" rx="7" fill="#2a3845" />
    <path d="M5 19 L16 9 L27 13 L18 15 L22 23 L14 17 Z" fill="#f2b33d" />
  </svg>
);

async function navFor(r: Role, ws: string): Promise<{ sub: string; items: NavItem[] }> {
  if (r === "customer") {
    return {
      sub: "Customer portal",
      items: [
        { href: "/portal", label: "Shipments", icon: "package" },
        { href: "/portal/requests", label: "Requests", icon: "messages" },
        { href: "/portal/quotes", label: "Quotes", icon: "tag" },
      ],
    };
  }
  const [[i], [c]] = await Promise.all([
    sql`select count(*) filter (where status <> 'done')::int as open, count(*) filter (where status = 'needs_approval')::int as approval from kestrel.conversations where ws = ${ws}`,
    sql`select count(*) filter (where status in ('open','investigating'))::int as n from kestrel.claims where ws = ${ws}`,
  ]);
  return {
    sub: "Columbus terminal",
    items: [
      { href: "/inbox", label: "Inbox", icon: "inbox", count: i.open },
      { href: "/loads", label: "Loads", icon: "truck" },
      { href: "/tracking", label: "Tracking board", icon: "map" },
      { href: "/appointments", label: "Appointments", icon: "calendar" },
      { href: "/customers", label: "Customers", icon: "building" },
      { href: "/claims", label: "Claims", icon: "shield", count: c.n },
      { href: "/quotes", label: "Quotes", icon: "tag" },
      { href: "/settings", label: "Agent and policies", icon: "bot", group: "Automation" },
      { href: "/settings/email", label: "Email intake", icon: "mail", group: "Automation" },
      { href: "/audit", label: "Audit log", icon: "log", group: "Automation" },
    ],
  };
}

export async function Shell({ title, actions, children, flush }: { title: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; flush?: boolean }) {
  const r = await getRole();
  const ws = await getWs();
  const nav = await navFor(r, ws);
  return (
    <div className="app">
      <aside className="side">
        <div className="org">
          <Mark />
          <span>
            <b>Kestrel</b>
            <small>{nav.sub}</small>
          </span>
        </div>
        <Nav items={nav.items} />
        <div className="side-foot">
          <p className="fiction">Kestrel Freight Lines is a fictional company. Portfolio project by Promise Okafor, with sample data.</p>
          {r === "ops" && <ResetButton />}
          <AccountMenu current={r} people={(Object.keys(PERSONA) as Role[]).map((k) => ({ role: k, ...PERSONA[k] }))} />
        </div>
      </aside>
      <div className="main">
        <header className="bar">
          <h1>{title}</h1>
          <span className="test" title="Everything in this workspace is sample data">
            Test data
          </span>
          <div className="bar-right">
            {actions}
            {r === "ops" && (
              <form action="/loads" className="search" role="search">
                <Search size={15} aria-hidden />
                <input name="q" placeholder="Search PRO, PO or customer" aria-label="Search loads" />
              </form>
            )}
          </div>
        </header>
        <div className={flush ? "content flush" : "content"}>{children}</div>
      </div>
    </div>
  );
}
