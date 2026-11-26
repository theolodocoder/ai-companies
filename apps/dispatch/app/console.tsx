"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Step } from "@/lib/agent";
import { approve, reject, resetWorkspace } from "@/lib/actions";

type EmailStatus = "new" | "needs_approval" | "replied" | "closed";
export type Data = {
  emails: { id: string; from_name: string; from_email: string; subject: string; body: string; received_at: string; status: EmailStatus; known: boolean }[];
  shipments: { pro: string; po: string | null; company: string; mode: string; origin: string; destination: string; pieces: number; weight_lb: number; status: string; eta: string; delivery_window: string | null; delivery_contact: string | null; notes: string; updated_at: string }[];
  runs: { id: number; email_id: string; status: string; steps: Step[]; started_at: string }[];
  actions: { id: number; run_id: number; email_id: string; kind: "send_reply" | "update_shipment"; payload: any; reason: string; status: "pending" | "approved" | "rejected"; decided_at: string | null; decided_by: string | null }[];
  sent: { email_id: string; to_email: string; subject: string; body: string; sent_at: string }[];
  audit: { id: number; at: string; actor: string; kind: string; summary: string; data: any; email_id: string | null }[];
};

type View = "inbox" | "shipments" | "audit";
type Live = { emailId: string; steps: Step[]; state: "running" | "busy" | "error"; message?: string; retryAfter?: number };

const TZ = { timeZone: "America/New_York" } as const;
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { ...TZ, hour: "numeric", minute: "2-digit" });
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { ...TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

const STATUS: Record<EmailStatus, [string, string]> = {
  new: ["New", "grey"],
  needs_approval: ["Needs approval", "amber"],
  replied: ["Replied", "green"],
  closed: ["Closed", "grey"],
};
const SHIP_STATUS: Record<string, [string, string]> = {
  booked: ["Booked", "grey"],
  picked_up: ["Picked up", "blue"],
  in_transit: ["In transit", "blue"],
  delayed: ["Delayed", "amber"],
  out_for_delivery: ["Out for delivery", "blue"],
  delivered: ["Delivered", "green"],
  exception: ["Exception", "red"],
};

export function Console({ data }: { data: Data }) {
  const [view, setView] = useState<View>("inbox");
  const [selected, setSelected] = useState(data.emails[0]?.id);
  const [live, setLive] = useState<Live | null>(null);
  const [resetting, startReset] = useTransition();
  const router = useRouter();
  const waiting = data.emails.filter((e) => e.status === "needs_approval").length;
  const email = data.emails.find((e) => e.id === selected);

  async function run(emailId: string) {
    setLive({ emailId, steps: [], state: "running" });
    try {
      const res = await fetch("/api/run", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ emailId }) });
      if (res.status === 429) {
        const j = await res.json();
        return setLive({ emailId, steps: [], state: "busy", retryAfter: j.retryAfter });
      }
      if (!res.ok || !res.body) return setLive({ emailId, steps: [], state: "error", message: "The agent couldn't start. Try again." });
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines.filter(Boolean)) {
          const msg = JSON.parse(line);
          if (msg.step) setLive((l) => l && { ...l, steps: [...l.steps, msg.step] });
          if (msg.busy) setLive((l) => l && { ...l, state: "busy", retryAfter: msg.retryAfter });
          if (msg.error) setLive((l) => l && { ...l, state: "error", message: msg.error });
          if (msg.done) setLive(null);
        }
      }
    } catch {
      setLive((l) => l && { ...l, state: "error", message: "Lost the connection to the agent. Try again." });
    }
    router.refresh();
  }

  return (
    <div className="app">
      <aside className="side">
        <div className="brand">
          <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden>
            <path d="M5 19 L16 9 L27 13 L18 15 L22 23 L14 17 Z" fill="var(--amber)" />
          </svg>
          <span>
            <b>Kestrel</b>
            <small>Freight Lines</small>
          </span>
        </div>
        <nav className="nav" aria-label="Main">
          <button aria-current={view === "inbox" ? "page" : undefined} onClick={() => setView("inbox")}>
            <Icon d="M3 7l7 5 7-5M3 6h14v9H3z" /> Ops inbox {waiting > 0 && <span className="count">{waiting}</span>}
          </button>
          <button aria-current={view === "shipments" ? "page" : undefined} onClick={() => setView("shipments")}>
            <Icon d="M2 6h10v7H2zM12 9h3l3 3v1h-6M5 16a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM15 16a1.5 1.5 0 100-3 1.5 1.5 0 000 3z" /> Shipments
          </button>
          <button aria-current={view === "audit" ? "page" : undefined} onClick={() => setView("audit")}>
            <Icon d="M5 3h10v14H5zM8 7h4M8 10h4M8 13h2" /> Audit log
          </button>
        </nav>
        <div className="side-foot">
          <div className="me">
            <span className="av">JK</span>
            <span>
              <b>Jordan Kim</b>
              <small>Dispatch, Columbus</small>
            </span>
          </div>
          <button className="reset" disabled={resetting} onClick={() => startReset(() => resetWorkspace())}>
            {resetting ? "Resetting" : "Reset sample data"}
          </button>
        </div>
      </aside>

      <div className="main">
        <header className="top">
          <h1>{view === "inbox" ? "Ops inbox" : view === "shipments" ? "Shipments" : "Audit log"}</h1>
          <span className="sandbox" title="This workspace uses sample data">Sandbox</span>
        </header>

        {view === "inbox" && (
          <div className="inbox">
            <ul className="mail-list" aria-label="Emails">
              {data.emails.map((e) => {
                const [label, tone] = STATUS[e.status];
                return (
                  <li key={e.id}>
                    <button aria-current={e.id === selected ? "true" : undefined} onClick={() => setSelected(e.id)}>
                      <span className="row1">
                        <b>{e.from_name}</b>
                        <time>{time(e.received_at)}</time>
                      </span>
                      <span className="subj">{e.subject}</span>
                      <span className="row3">
                        <span className={`tag ${tone}`}>{label}</span>
                        {!e.known && <span className="tag grey">Not a customer</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {email ? <EmailPane key={email.id} email={email} data={data} live={live?.emailId === email.id ? live : null} running={!!live && live.state === "running"} onRun={() => run(email.id)} /> : <div />}
          </div>
        )}
        {view === "shipments" && <Shipments data={data} />}
        {view === "audit" && <Audit data={data} />}
        <footer className="foot">Kestrel Freight Lines is a fictional company. This is a portfolio project by Promise Okafor, built with sample data.</footer>
      </div>
    </div>
  );
}

function EmailPane({ email, data, live, running, onRun }: { email: Data["emails"][number]; data: Data; live: Live | null; running: boolean; onRun: () => void }) {
  const lastRun = data.runs.find((r) => r.email_id === email.id);
  const actions = data.actions.filter((a) => a.email_id === email.id && a.run_id === lastRun?.id);
  const pending = actions.filter((a) => a.status === "pending");
  const sent = data.sent.filter((s) => s.email_id === email.id);
  const steps = live ? live.steps : lastRun?.steps ?? [];
  const isLive = live?.state === "running";

  return (
    <section className="pane" aria-label="Email">
      <article className="mail">
        <h2>{email.subject}</h2>
        <p className="from">
          <b>{email.from_name}</b> &lt;{email.from_email}&gt;
          <time>{when(email.received_at)}</time>
        </p>
        <div className="body">{email.body}</div>
      </article>

      <section className="agent" aria-label="Agent">
        <div className="agent-head">
          <h3>Agent</h3>
          {email.status !== "replied" && (
            <button className="btn dark" onClick={onRun} disabled={running}>
              {isLive ? "Working" : lastRun ? "Run again" : "Run agent"}
            </button>
          )}
        </div>
        {!steps.length && !isLive && !live && (
          <p className="hint">The agent reads this email, checks the shipment and drafts a reply. Nothing is sent or changed until you approve it.</p>
        )}
        {steps.length > 0 && (
          <ol className="steps">
            {steps.map((s, i) => (
              <StepRow key={i} s={s} />
            ))}
            {isLive && (
              <li className="step working">
                <span className="dot" />
                Thinking
              </li>
            )}
          </ol>
        )}
        {!steps.length && isLive && (
          <ol className="steps">
            <li className="step working">
              <span className="dot" />
              Reading the email
            </li>
          </ol>
        )}
        {live?.state === "busy" && (
          <p className="notice" role="status">
            The agent is busy right now. Try again in {(live.retryAfter ?? 30) < 90 ? `${live.retryAfter ?? 30} seconds` : `${Math.ceil((live.retryAfter ?? 60) / 60)} minutes`}.
          </p>
        )}
        {live?.state === "error" && (
          <p className="notice" role="alert">
            {live.message}
          </p>
        )}
      </section>

      {!live && pending.length > 0 && (
        <section className="approvals" aria-label="Waiting for your approval">
          <h3>Waiting for you</h3>
          {pending
            .sort((a, b) => (a.kind === "update_shipment" ? -1 : 1) - (b.kind === "update_shipment" ? -1 : 1))
            .map((a) => (a.kind === "update_shipment" ? <UpdateCard key={a.id} a={a} /> : <ReplyCard key={a.id} a={a} />))}
        </section>
      )}

      {!live && actions.some((a) => a.status !== "pending") && (
        <ul className="decided">
          {actions
            .filter((a) => a.status !== "pending")
            .map((a) => (
              <li key={a.id} className={a.status}>
                {a.status === "approved" ? "Approved" : "Rejected"}: {a.kind === "send_reply" ? "reply" : `update to ${a.payload.pro}`}
                {a.decided_by && a.decided_by !== "system" && ` by ${a.decided_by}`}
                {a.decided_at && `, ${time(a.decided_at)}`}
              </li>
            ))}
        </ul>
      )}

      {sent.map((s, i) => (
        <article key={i} className="sent">
          <p className="sent-head">
            Sent to {s.to_email}, {when(s.sent_at)}
          </p>
          <b>{s.subject}</b>
          <div className="body">{s.body}</div>
        </article>
      ))}
    </section>
  );
}

function describe(s: Extract<Step, { type: "tool" }>): [string, string] {
  const r = s.result as any;
  const ref = String(s.args.ref ?? "");
  if (r?.error) return [labelFor(s.name, ref, s.args), r.error.split(".")[0]];
  switch (s.name) {
    case "find_customer":
      return ["Looked up the sender", r?.company ? `${r.company}, account ${r.id}` : "Not a contact on any customer account"];
    case "list_shipments":
      return ["Listed their shipments", Array.isArray(r) ? `${r.length} shipments` : "None"];
    case "get_shipment":
      return [`Opened ${r.pro}`, `${SHIP_STATUS[r.status]?.[0] ?? r.status}, ${r.origin} to ${r.destination}`];
    case "check_eta":
      return [`Checked the ETA for ${r.pro}`, `${r.on_time === "at risk" ? "At risk" : r.on_time === "delivered" ? "Delivered" : "On schedule"}, ETA ${r.eta}`];
    case "get_policy":
      return [`Read the ${String(s.args.topic).replace(/_/g, " ")} policy`, String(r.policy ?? "").split(".")[0]];
    case "propose_shipment_update":
      return [`Proposed an update to ${ref}`, "Sent to you for approval"];
    case "draft_reply":
      return ["Drafted a reply", "Sent to you for approval"];
    default:
      return [s.name, ""];
  }
}
const labelFor = (name: string, ref: string, args: Record<string, unknown>) =>
  ({ get_shipment: `Tried to open ${ref}`, check_eta: `Tried to check ${ref}`, propose_shipment_update: `Tried to update ${ref}`, get_policy: `Looked for the ${String(args.topic)} policy` })[name] ?? name;

function StepRow({ s }: { s: Step }) {
  if (s.type === "proposed") return null;
  if (s.type === "note") return <li className="step note">{s.text}</li>;
  const [title, detail] = describe(s);
  const blocked = !!(s.result as any)?.error;
  return (
    <li className={`step ${blocked ? "blocked" : ""}`}>
      <span className="dot" />
      <details>
        <summary>
          <b>{title}</b>
          <span>{detail}</span>
        </summary>
        <pre>{`${s.name}(${JSON.stringify(s.args)})\n\n${JSON.stringify(s.result, null, 2)}`}</pre>
      </details>
    </li>
  );
}

function UpdateCard({ a }: { a: Data["actions"][number] }) {
  const [pending, start] = useTransition();
  const changes = a.payload.changes as Record<string, { from: string | null; to: string }>;
  return (
    <div className="card">
      <p className="card-title">
        Update shipment <b>{a.payload.pro}</b>
      </p>
      <p className="why">{a.reason}</p>
      <dl className="diff">
        {Object.entries(changes).map(([k, v]) => (
          <div key={k}>
            <dt>{k === "note" ? "Add note" : k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())}</dt>
            <dd>
              {v.from && <del>{v.from}</del>}
              <ins>{v.to}</ins>
            </dd>
          </div>
        ))}
      </dl>
      <div className="card-actions">
        <button className="btn primary" disabled={pending} onClick={() => start(() => approve(a.id))}>
          Approve update
        </button>
        <button className="btn" disabled={pending} onClick={() => start(() => reject(a.id))}>
          Reject
        </button>
      </div>
    </div>
  );
}

function ReplyCard({ a }: { a: Data["actions"][number] }) {
  const [pending, start] = useTransition();
  const [subject, setSubject] = useState(a.payload.subject as string);
  const [body, setBody] = useState(a.payload.body as string);
  useEffect(() => {
    setSubject(a.payload.subject);
    setBody(a.payload.body);
  }, [a.payload.subject, a.payload.body]);
  return (
    <div className="card">
      <p className="card-title">
        Reply to <b>{a.payload.to}</b>
      </p>
      <label className="field">
        <span>Subject</span>
        <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={160} />
      </label>
      <label className="field">
        <span>Message</span>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} rows={8} />
      </label>
      <div className="card-actions">
        <button className="btn primary" disabled={pending || body.trim().length < 10} onClick={() => start(() => approve(a.id, { subject, body }))}>
          Approve and send
        </button>
        <button className="btn" disabled={pending} onClick={() => start(() => reject(a.id))}>
          Reject
        </button>
      </div>
    </div>
  );
}

function Shipments({ data }: { data: Data }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>PRO</th>
            <th>Customer</th>
            <th>Lane</th>
            <th>Status</th>
            <th>ETA</th>
            <th>Delivery window</th>
            <th>Notes</th>
          </tr>
        </thead>
        <tbody>
          {data.shipments.map((s) => {
            const [label, tone] = SHIP_STATUS[s.status] ?? [s.status, "grey"];
            return (
              <tr key={s.pro}>
                <td>
                  <b>{s.pro}</b>
                  <small>{s.po}</small>
                </td>
                <td>{s.company}</td>
                <td>
                  {s.origin} to {s.destination}
                  <small>
                    {s.mode}, {s.pieces} pcs, {s.weight_lb.toLocaleString()} lb
                  </small>
                </td>
                <td>
                  <span className={`tag ${tone}`}>{label}</span>
                </td>
                <td className="num">{when(s.eta)}</td>
                <td>
                  {s.delivery_window ?? <span className="muted">Not set</span>}
                  {s.delivery_contact && <small>{s.delivery_contact}</small>}
                </td>
                <td className="notes">{s.notes || <span className="muted">None</span>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Audit({ data }: { data: Data }) {
  if (!data.audit.length) return <p className="empty-state">Nothing yet. Run the agent on an email in the inbox and every step it takes will show up here.</p>;
  return (
    <div className="table-wrap">
      <table className="table audit">
        <thead>
          <tr>
            <th>Time</th>
            <th>Who</th>
            <th>What</th>
            <th>Email</th>
            <th>Details</th>
          </tr>
        </thead>
        <tbody>
          {data.audit.map((a) => (
            <tr key={a.id}>
              <td className="num">{when(a.at)}</td>
              <td>
                <span className={`actor ${a.actor === "agent" ? "agent" : a.actor === "system" ? "system" : "person"}`}>{a.actor === "agent" ? "Agent" : a.actor === "system" ? "System" : a.actor}</span>
              </td>
              <td>{a.summary}</td>
              <td className="muted">{a.email_id}</td>
              <td>
                <details>
                  <summary>View</summary>
                  <pre>{JSON.stringify(a.data, null, 2)}</pre>
                </details>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Icon = ({ d }: { d: string }) => (
  <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden>
    <path d={d} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
  </svg>
);
