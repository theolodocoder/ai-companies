import { sql } from "@ai/core/db";
import { PERSONA, PORTAL_CLIENT, clients as getClients, role as getRole, ws as getWs, type Role } from "@/lib/session";
import { AccountMenu } from "./account-menu";
import { ClientPicker } from "./client-picker";
import { Nav, type NavItem } from "./nav";
import { ResetButton } from "./reset-button";

export const Mark = ({ size = 30 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
    <rect width="32" height="32" rx="7" fill="#1a4d3d" />
    <path d="M9 9h14M9 9v14M15 9v14M21 9v14M9 15h14M9 21h14" stroke="#7fd1ae" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);

/** `client` is the client in view for firm pages (from the URL). */
export async function Shell({ title, client, actions, children }: { title: React.ReactNode; client?: string; actions?: React.ReactNode; children: React.ReactNode }) {
  const r: Role = await getRole();
  const w = await getWs();
  let items: NavItem[];
  let picker: React.ReactNode = null;
  if (r === "client") {
    const [{ n }] = await sql`select count(*)::int as n from tallyhouse.receipt_requests where ws = ${w} and client_id = ${PORTAL_CLIENT} and status = 'open'`;
    items = [
      { href: "/portal", label: "Home", icon: "home", count: n },
      { href: "/portal/documents", label: "Documents", icon: "inbox" },
      { href: "/portal/reports", label: "Spending", icon: "chart" },
    ];
  } else {
    const list = await getClients();
    const c = client ?? null;
    const [counts] = c
      ? await sql`select (select count(*)::int from tallyhouse.documents where ws = ${w} and client_id = ${c} and status in ('needs_review', 'failed', 'queued')) as review,
          (select count(*)::int from tallyhouse.transactions where ws = ${w} and client_id = ${c} and status in ('unmatched', 'requested')) as missing`
      : [{ review: 0, missing: 0 }];
    picker = <ClientPicker clients={list} current={c} />;
    items = [
      { href: "/clients", label: "All clients", icon: "users" },
      ...(c
        ? ([
            { href: `/c/${c}/documents`, label: "Documents", icon: "inbox", count: counts.review, group: "This client" },
            { href: `/c/${c}/bank`, label: "Bank feed", icon: "bank", count: counts.missing, group: "This client" },
            { href: `/c/${c}/vendors`, label: "Vendors and rules", icon: "store", group: "This client" },
            { href: `/c/${c}/reports`, label: "Reports", icon: "chart", group: "This client" },
            { href: `/c/${c}/exports`, label: "Exports", icon: "file", group: "This client" },
          ] as NavItem[])
        : []),
      { href: "/settings", label: "Review settings", icon: "settings", group: "Firm" },
      { href: "/settings/intake", label: "Email intake", icon: "mail", group: "Firm" },
      { href: "/audit", label: "Activity log", icon: "log", group: "Firm" },
    ];
  }
  return (
    <div className="app">
      <aside className="side">
        <div className="org">
          <Mark />
          <span>
            <b>Tallyhouse</b>
            <small>{r === "client" ? "Greenleaf Family Dental" : "Accounting"}</small>
          </span>
        </div>
        {picker}
        <Nav items={items} />
        <div className="side-foot">
          <p className="fiction">Tallyhouse Accounting is a fictional company. Portfolio project by Promise Okafor, with sample data.</p>
          {r === "firm" && <ResetButton />}
          <AccountMenu current={r} people={(Object.keys(PERSONA) as Role[]).map((k) => ({ role: k, ...PERSONA[k] }))} />
        </div>
      </aside>
      <div className="main">
        <header className="bar">
          <h1>{title}</h1>
          <span className="test" title="Everything in this workspace is sample data">
            Test data
          </span>
          <div className="bar-right">{actions}</div>
        </header>
        <div className="content">{children}</div>
      </div>
    </div>
  );
}
