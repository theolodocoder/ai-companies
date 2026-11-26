import { Search } from "lucide-react";
import { sql } from "@ai/core/db";
import { PERSONA, role as getRole, ws as getWs, type Role } from "@/lib/session";
import { AccountMenu } from "./account-menu";
import { Logo } from "./logo";
import { Nav, type NavItem } from "./nav";

async function navFor(r: Role, ws: string): Promise<{ org: string; sub: string; items: NavItem[] }> {
  if (r === "resident") {
    const [c] = await sql`select count(*)::int as n from larkspur.maintenance where ws = ${ws} and resident_id = 'R-MAYA' and status not in ('done', 'cancelled')`;
    return {
      org: "Larkspur Row", sub: "410 Larkspur Row, Apt 4C",
      items: [
        { href: "/resident", label: "Home", icon: "home" },
        { href: "/resident/payments", label: "Payments", icon: "card" },
        { href: "/resident/maintenance", label: "Maintenance", icon: "wrench", count: c.n },
        { href: "/resident/documents", label: "Lease and documents", icon: "file" },
        { href: "/resident/ask", label: "Ask Larkspur", icon: "sparkles", group: "Help" },
        { href: "/resident/contact", label: "Contact the office", icon: "phone", group: "Help" },
      ],
    };
  }
  if (r === "owner") {
    return {
      org: "Larkspur Row", sub: "Owner portal",
      items: [
        { href: "/owner", label: "Overview", icon: "layout" },
        { href: "/owner/statements", label: "Statements", icon: "receipt" },
        { href: "/owner/maintenance", label: "Maintenance", icon: "wrench" },
        { href: "/owner/documents", label: "Agreement and documents", icon: "file" },
        { href: "/owner/ask", label: "Ask Larkspur", icon: "sparkles", group: "Help" },
      ],
    };
  }
  const [[m], [g]] = await Promise.all([
    sql`select count(*)::int as n from larkspur.maintenance where ws = ${ws} and status = 'new'`,
    sql`select count(*)::int as n from larkspur.questions where ws = ${ws} and status = 'abstained' and resolved_by_doc is null`,
  ]);
  return {
    org: "Larkspur Row", sub: "Management console",
    items: [
      { href: "/manage", label: "Dashboard", icon: "layout" },
      { href: "/manage/maintenance", label: "Maintenance", icon: "wrench", count: m.n },
      { href: "/manage/residents", label: "Residents and rent", icon: "users" },
      { href: "/manage/conversations", label: "Conversations", icon: "messages", group: "Help desk" },
      { href: "/manage/unanswered", label: "Unanswered", icon: "help", count: g.n, group: "Help desk" },
      { href: "/manage/knowledge", label: "Knowledge base", icon: "book", group: "Help desk" },
      { href: "/manage/quality", label: "Answer quality", icon: "gauge", group: "Help desk" },
      { href: "/manage/widget", label: "Website widget", icon: "code", group: "Help desk" },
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
          <Logo />
          <span>
            <b>{nav.org}</b>
            <small>{nav.sub}</small>
          </span>
        </div>
        <Nav items={nav.items} />
        <p className="fiction">Larkspur Row Residential is a fictional company. Portfolio project by Promise Okafor, with sample data.</p>
        <AccountMenu current={r} people={(Object.keys(PERSONA) as Role[]).map((k) => ({ role: k, ...PERSONA[k] }))} />
      </aside>
      <div className="main">
        <header className="bar">
          <h1>{title}</h1>
          <span className="test" title="Everything in this workspace is sample data">Test data</span>
          <div className="bar-right">
            {actions}
            <form action={r === "manager" ? "/manage/residents" : r === "owner" ? "/owner/ask" : "/resident/ask"} className="search" role="search">
              <Search size={15} aria-hidden />
              <input name="q" placeholder={r === "manager" ? "Search residents and units" : "Ask a question"} aria-label="Search" />
            </form>
          </div>
        </header>
        <div className={flush ? "content flush" : "content"}>{children}</div>
      </div>
    </div>
  );
}
