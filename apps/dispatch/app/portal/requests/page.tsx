import Link from "next/link";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { RequestForm } from "@/components/portal-forms";
import { PORTAL_CUSTOMER, ws } from "@/lib/session";
import { when } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Requests({ searchParams }: { searchParams: Promise<{ c?: string; new?: string; about?: string }> }) {
  const sp = await searchParams;
  const w = await ws();
  const convs = await sql`select c.*, exists (select 1 from kestrel.messages m where m.ws = c.ws and m.conversation_id = c.id and m.direction = 'out') as answered
    from kestrel.conversations c where c.ws = ${w} and lower(c.from_email) = ${PORTAL_CUSTOMER.email} order by c.last_at desc`;
  const selected = sp.new ? null : convs.find((c) => String(c.id) === sp.c) ?? convs[0];
  const messages = selected ? await sql`select * from kestrel.messages where ws = ${w} and conversation_id = ${selected.id} and direction <> 'note' order by at` : [];
  return (
    <Shell title="Requests" actions={<Link className="btn primary" href="/portal/requests?new=1">New request</Link>}>
      <div className="grid2" style={{ gridTemplateColumns: "340px minmax(0, 1fr)", alignItems: "start" }}>
        <div className="card">
          {convs.map((c) => (
            <Link key={c.id} href={`/portal/requests?c=${c.id}`} className="msg" style={selected?.id === c.id ? { background: "var(--accent-soft)" } : undefined}>
              <span className="lg">{c.channel === "portal" ? "P" : "@"}</span>
              <b>{c.subject}</b>
              <time>{when(c.last_at).split(", ").slice(0, 2).join(", ")}</time>
              <span className="meta"><span className={`pill ${c.answered ? "p-green" : "p-blue"}`}>{c.answered ? "Answered" : "Received"}</span></span>
            </Link>
          ))}
          {!convs.length && <p className="empty">No requests yet.</p>}
        </div>
        {selected ? (
          <div className="stack">
            <h2 style={{ margin: 0, fontSize: 18 }}>{selected.subject}</h2>
            {messages.map((m) => (
              <article key={m.id} className={`mail ${m.direction}`}>
                <div className="from"><b>{m.direction === "in" ? "You" : "Kestrel Ops"}</b><time>{when(m.at)}</time></div>
                <div className="body">{m.body}</div>
              </article>
            ))}
            {!messages.some((m) => m.direction === "out") && <p className="muted small">Our team usually replies within the hour.</p>}
          </div>
        ) : (
          <div className="card card-b" style={{ paddingTop: 16 }}>
            <b style={{ display: "block", marginBottom: 12 }}>New request</b>
            <RequestForm about={sp.about} />
          </div>
        )}
      </div>
    </Shell>
  );
}
