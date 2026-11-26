import Link from "next/link";
import { Clock3 } from "lucide-react";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { AgentPanel, Approvals, Composer, ConvActions } from "@/components/inbox-client";
import { ws } from "@/lib/session";
import { CONV, SHIP, ago, initials, when, usd } from "@/lib/format";

export const dynamic = "force-dynamic";
const VIEWS = { open: "Open", approval: "Needs approval", mine: "Mine", done: "Done", all: "All" } as const;
type View = keyof typeof VIEWS;

export default async function Inbox({ searchParams }: { searchParams: Promise<{ view?: View; c?: string }> }) {
  const sp = await searchParams;
  const view: View = sp.view && sp.view in VIEWS ? sp.view : "open";
  const w = await ws();
  const [[settings], list] = await Promise.all([
    sql`select reply_target_minutes, auto_draft from kestrel.workspaces where id = ${w}`,
    sql`select c.*, cu.company,
          (select body from kestrel.messages m where m.ws = c.ws and m.conversation_id = c.id order by at desc limit 1) as preview,
          (select max(at) from kestrel.messages m where m.ws = c.ws and m.conversation_id = c.id and direction = 'in') as last_in,
          (select max(at) from kestrel.messages m where m.ws = c.ws and m.conversation_id = c.id and direction = 'out') as last_out
        from kestrel.conversations c left join kestrel.customers cu on cu.ws = c.ws and cu.id = c.customer_id
        where c.ws = ${w} and (${view} = 'all' or (${view} = 'open' and c.status <> 'done') or (${view} = 'approval' and c.status = 'needs_approval')
          or (${view} = 'mine' and c.assigned_to = 'Jordan Kim' and c.status <> 'done') or (${view} = 'done' and c.status = 'done'))
        order by case when c.status = 'needs_approval' then 0 when c.status = 'open' then 1 else 2 end, c.last_at desc`,
  ]);
  const selectedId = Number(sp.c) || Number(list[0]?.id) || 0;
  const [conv] = selectedId ? await sql`select c.*, cu.company, cu.terms, cu.phone, cu.since from kestrel.conversations c left join kestrel.customers cu on cu.ws = c.ws and cu.id = c.customer_id where c.ws = ${w} and c.id = ${selectedId}` : [];
  const [messages, [run], actions, [ship], events, [stats]] = conv
    ? await Promise.all([
        sql`select * from kestrel.messages where ws = ${w} and conversation_id = ${conv.id} order by at`,
        sql`select * from kestrel.runs where ws = ${w} and conversation_id = ${conv.id} order by id desc limit 1`,
        sql`select a.* from kestrel.actions a where a.ws = ${w} and a.conversation_id = ${conv.id} and a.run_id = (select max(id) from kestrel.runs r where r.ws = ${w} and r.conversation_id = ${conv.id}) order by a.id`,
        conv.pro ? sql`select * from kestrel.shipments where ws = ${w} and pro = ${conv.pro}` : Promise.resolve([]),
        conv.pro ? sql`select * from kestrel.events where ws = ${w} and pro = ${conv.pro} order by at desc limit 5` : Promise.resolve([]),
        conv.customer_id
          ? sql`select count(*) filter (where status not in ('delivered','booked'))::int as moving, count(*) filter (where status = 'delivered')::int as delivered,
                coalesce(sum(rate) filter (where pickup_at > now() - interval '90 days'), 0)::float as revenue from kestrel.shipments where ws = ${w} and customer_id = ${conv.customer_id}`
          : Promise.resolve([]),
      ])
    : [[], [], [], [], [], []];

  const sla = (c: (typeof list)[number]) => {
    if (c.status === "done" || (c.last_out && c.last_out > c.last_in)) return null;
    const due = new Date(c.last_in).getTime() + settings.reply_target_minutes * 60000;
    const m = Math.round((due - Date.now()) / 60000);
    return { late: m < 0, text: m < 0 ? `${ago(new Date(Date.now() + m * 60000))} late` : `reply in ${m < 60 ? `${m}m` : `${Math.round(m / 60)}h`}` };
  };

  return (
    <Shell title="Inbox" flush>
      <div className={`inbox ${conv?.pro || conv?.customer_id ? "" : "no-ctx"}`}>
        <div className="list">
          <nav className="list-h" aria-label="Views">
            {(Object.keys(VIEWS) as View[]).map((k) => (
              <Link key={k} href={`/inbox?view=${k}`} className={k === view ? "on" : undefined}>
                {VIEWS[k]}
              </Link>
            ))}
          </nav>
          <div className="list-items">
            {list.map((c) => {
              const s = sla(c);
              return (
                <Link key={c.id} href={`/inbox?view=${view}&c=${c.id}`} className={`msg ${Number(c.id) === selectedId ? "on" : ""}`}>
                  <span className="lg">{initials(c.company ?? c.from_name)}</span>
                  <b>
                    {c.from_name}
                    {c.company ? `, ${c.company}` : ""}
                  </b>
                  <time>{ago(c.last_at)}</time>
                  <span className="sub">
                    <b style={{ fontWeight: 600 }}>{c.subject}</b> {String(c.preview ?? "").slice(0, 80)}
                  </span>
                  <span className="meta">
                    <span className={`pill ${CONV[c.status][1]}`}>{CONV[c.status][0]}</span>
                    {c.pro && <span className="pill p-grey">{c.pro}</span>}
                    {!c.customer_id && <span className="pill p-grey">Not a customer</span>}
                    {c.channel === "portal" && <span className="pill p-violet">Portal</span>}
                    {s && (
                      <span className={`sla ${s.late ? "late" : ""}`}>
                        <Clock3 size={12} aria-hidden /> {s.text}
                      </span>
                    )}
                  </span>
                </Link>
              );
            })}
            {!list.length && <p className="empty">Nothing here.</p>}
          </div>
        </div>

        {conv ? (
          <section className="conv" aria-label="Conversation">
            <div className="conv-h">
              <h2>{conv.subject}</h2>
              <span className={`pill ${CONV[conv.status][1]}`}>{CONV[conv.status][0]}</span>
              <div className="acts">
                <ConvActions id={Number(conv.id)} status={conv.status} assigned={conv.assigned_to} />
              </div>
            </div>
            <div className="conv-b">
              {messages.map((m) => (
                <article key={m.id} className={`mail ${m.direction}`}>
                  <div className="from">
                    <span className="av" style={m.direction === "in" ? undefined : { background: "var(--steel-2)", color: "var(--amber-brand)" }}>
                      {initials(m.author)}
                    </span>
                    <span>
                      <b>{m.direction === "note" ? `${m.author}, internal note` : m.author}</b>{" "}
                      {m.direction === "in" && <small>&lt;{conv.from_email}&gt;</small>}
                    </span>
                    <time>{when(m.at)}</time>
                  </div>
                  <div className="body">{m.body}</div>
                </article>
              ))}
              <AgentPanel
                conversationId={Number(conv.id)}
                run={run ? { id: Number(run.id), status: run.status, trigger: run.trigger, ms: run.ms, steps: run.steps, at: new Date(run.started_at).toISOString() } : null}
                autoDraft={settings.auto_draft}
              />
              <Approvals
                actions={actions.map((a) => ({ id: Number(a.id), kind: a.kind, payload: a.payload, reason: a.reason, status: a.status, decided_by: a.decided_by, edited: a.edited }))}
              />
              {conv.status !== "done" && <Composer conversationId={Number(conv.id)} />}
            </div>
          </section>
        ) : (
          <div className="empty" style={{ padding: 40 }}>
            Inbox zero.
          </div>
        )}

        {conv && (conv.pro || conv.customer_id) && (
          <aside className="ctx" aria-label="Context">
            {ship && (
              <div>
                <h4>Shipment</h4>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                  <Link href={`/loads/${ship.pro}`} style={{ fontWeight: 700, fontSize: 15 }}>
                    {ship.pro}
                  </Link>
                  <span className={`pill ${SHIP[ship.status][1]}`}>{SHIP[ship.status][0]}</span>
                </div>
                <dl className="kv">
                  <dt>PO</dt>
                  <dd>{ship.po}</dd>
                  <dt>Lane</dt>
                  <dd>
                    {ship.origin} to {ship.destination}
                  </dd>
                  <dt>Load</dt>
                  <dd>
                    {ship.mode}, {ship.pieces} pcs, {Number(ship.weight_lb).toLocaleString()} lb
                  </dd>
                  <dt>Window</dt>
                  <dd>{ship.delivery_window ?? "Not set"}</dd>
                  <dt>ETA</dt>
                  <dd style={{ color: ["delayed", "exception"].includes(ship.status) ? "var(--red)" : undefined }}>{when(ship.eta)}</dd>
                  <dt>Driver</dt>
                  <dd>{ship.driver ? `${ship.driver}, ${ship.truck}` : "Not assigned"}</dd>
                </dl>
              </div>
            )}
            {events.length > 0 && (
              <div>
                <h4>Latest tracking</h4>
                <ul className="tl">
                  {events.map((e) => (
                    <li key={e.id} className={e.kind}>
                      <b>{e.detail}</b>
                      <span>
                        {e.location}, {when(e.at)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {conv.customer_id && stats && (
              <div>
                <h4>Customer</h4>
                <dl className="kv">
                  <dt>Account</dt>
                  <dd>
                    <Link href={`/customers/${conv.customer_id}`}>{conv.company}</Link>
                  </dd>
                  <dt>Terms</dt>
                  <dd>{conv.terms}</dd>
                  <dt>On the road</dt>
                  <dd>{stats.moving} loads</dd>
                  <dt>Revenue, 90d</dt>
                  <dd>{usd(stats.revenue)}</dd>
                </dl>
              </div>
            )}
          </aside>
        )}
      </div>
    </Shell>
  );
}
