"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bot, Check, X, Loader2, Send, UserPlus, UserMinus, CheckCheck, RotateCcw } from "lucide-react";
import type { Step } from "@/lib/agent";
import { approve, reject, reply, setConversation } from "@/lib/actions";

const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

// ---------- agent ----------

type Run = { id: number; status: string; trigger: string; ms: number | null; steps: Step[]; at: string } | null;
type Live = { steps: Step[]; state: "running" | "busy" | "error"; message?: string; retryAfter?: number };

function describe(s: Extract<Step, { type: "tool" }>): [string, string, boolean] {
  const r = s.result as any;
  const ref = String(s.args.ref ?? "");
  if (r?.error) return [`${s.name.replace(/_/g, " ")}${ref ? ` ${ref}` : ""}`, String(r.error).split(". ")[0], true];
  switch (s.name) {
    case "find_customer": return ["Looked up the sender", r?.company ? `${r.company}, ${r.id}` : "Not a contact on any customer account", false];
    case "list_shipments": return ["Listed their shipments", Array.isArray(r) ? `${r.length} shipments` : "None", false];
    case "get_shipment": return [`Opened ${r.pro}`, `${r.status.replace(/_/g, " ")}, ${r.origin} to ${r.destination}`, false];
    case "check_eta": return [`Checked the ETA for ${r.pro}`, `${r.on_time}, ETA ${r.eta}`, false];
    case "get_proof_of_delivery": return [`Got the POD for ${r.pro}`, `Signed by ${r.signed_by}, ${r.delivered_at}`, false];
    case "get_policy": return [`Read the ${String(s.args.topic).replace(/_/g, " ")} policy`, String(r.body ?? "").split(". ")[0], false];
    case "estimate_quote": return ["Priced the lane", `${r.origin} to ${r.destination}, ${r.miles} mi, ${usd(r.total)}`, false];
    case "propose_quote": return ["Proposed a quote", r.done ? "Sent automatically" : "Waiting for approval", false];
    case "propose_shipment_update": return [`Proposed an update to ${ref}`, r.done ? "Applied automatically" : "Waiting for approval", false];
    case "propose_claim": return [`Proposed a claim on ${ref}`, r.done ? "Opened automatically" : "Waiting for approval", false];
    case "draft_reply": return ["Drafted the reply", r.done ? "Sent automatically" : "Waiting for approval", false];
    default: return [s.name, "", false];
  }
}

function Trace({ steps, working }: { steps: Step[]; working?: boolean }) {
  return (
    <ul className="trace">
      {steps.map((s, i) => {
        if (s.type !== "tool") return s.type === "note" ? <li key={i} style={{ color: "var(--red)" }}>{s.text}</li> : null;
        const [title, detail, bad] = describe(s);
        return (
          <li key={i} className={bad ? "bad" : undefined}>
            {bad ? <X size={13} color="var(--red)" aria-hidden /> : <Check size={13} color="var(--green)" aria-hidden />}
            <details>
              <summary>
                <code>{s.name}</code>
                <span>{title}</span>
                <span className="muted">{detail}</span>
              </summary>
              <pre>{`${s.name}(${JSON.stringify(s.args)})\n\n${JSON.stringify(s.result, null, 2)}`}</pre>
            </details>
          </li>
        );
      })}
      {working && (
        <li className="working">
          <Loader2 size={13} className="spin" aria-hidden /> {steps.length ? "Thinking" : "Reading the thread"}
        </li>
      )}
    </ul>
  );
}

export function AgentPanel({ conversationId, run, autoDraft }: { conversationId: number; run: Run; autoDraft: boolean }) {
  const [live, setLive] = useState<Live | null>(null);
  const router = useRouter();
  const recentAuto = run?.status === "running" && run.trigger === "auto";

  // An auto-draft started when the email arrived may still be running: check back until it finishes.
  useEffect(() => {
    if (!recentAuto) return;
    const t = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(t);
  }, [recentAuto, router]);

  async function start() {
    setLive({ steps: [], state: "running" });
    try {
      const res = await fetch("/api/run", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ conversationId }) });
      if (res.status === 429) {
        const j = await res.json();
        return setLive({ steps: [], state: "busy", retryAfter: j.retryAfter });
      }
      if (!res.ok || !res.body) return setLive({ steps: [], state: "error", message: "The agent couldn't start. Try again." });
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines.filter(Boolean)) {
          const m = JSON.parse(line);
          if (m.step) setLive((l) => l && { ...l, steps: [...l.steps, m.step] });
          if (m.busy) setLive((l) => l && { ...l, state: "busy", retryAfter: m.retryAfter });
          if (m.error) setLive((l) => l && { ...l, state: "error", message: m.error });
          if (m.done) setLive(null);
        }
      }
    } catch {
      setLive((l) => l && { ...l, state: "error", message: "Lost the connection to the agent. Try again." });
    }
    router.refresh();
  }

  const steps = live?.steps ?? run?.steps ?? [];
  const running = live?.state === "running" || recentAuto;
  return (
    <section className="agent" aria-label="Ops agent">
      <div className="agent-h">
        <Bot size={16} aria-hidden />
        <b>Ops agent</b>
        <span className="muted">
          {running
            ? "working"
            : run
              ? `${run.trigger === "auto" ? "ran when the email arrived" : "ran"}${run.ms ? `, ${(run.ms / 1000).toFixed(1)} s` : ""}${run.status === "busy" ? ", paused (model busy)" : run.status === "failed" ? ", failed" : ""}`
              : autoDraft
                ? "hasn't run on this thread"
                : "auto-draft is off"}
        </span>
        <span className="right">
          <button className="btn sm" onClick={start} disabled={running}>
            {run ? <RotateCcw size={13} aria-hidden /> : <Bot size={13} aria-hidden />} {run ? "Run again" : "Run agent"}
          </button>
        </span>
      </div>
      {(steps.length > 0 || running) && <Trace steps={steps} working={running} />}
      {!steps.length && !running && !live && (
        <p className="muted small" style={{ margin: 0, padding: "10px 14px" }}>
          The agent reads the thread, checks the shipment, policies and rates, and drafts the reply and any changes. Nothing goes out until you approve it.
        </p>
      )}
      {live?.state === "busy" && (
        <p className="notice" style={{ margin: 10 }}>
          The agent is busy right now. Try again in {(live.retryAfter ?? 30) < 90 ? `${live.retryAfter ?? 30} seconds` : `${Math.ceil((live.retryAfter ?? 60) / 60)} minutes`}.
        </p>
      )}
      {live?.state === "error" && <p className="notice bad" style={{ margin: 10 }}>{live.message}</p>}
    </section>
  );
}

// ---------- approvals ----------

type A = { id: number; kind: "send_reply" | "update_shipment" | "open_claim" | "send_quote"; payload: any; reason: string; status: string; decided_by: string | null; edited: boolean };
const KIND: Record<A["kind"], string> = { send_reply: "Reply", update_shipment: "Shipment update", open_claim: "Claim", send_quote: "Quote" };

export function Approvals({ actions }: { actions: A[] }) {
  const pending = actions.filter((a) => a.status === "pending").sort((a, b) => (a.kind === "send_reply" ? 1 : 0) - (b.kind === "send_reply" ? 1 : 0));
  const decided = actions.filter((a) => a.status !== "pending");
  return (
    <>
      {pending.map((a) => (
        <Card key={a.id} a={a} />
      ))}
      {decided.length > 0 && (
        <div className="done-actions">
          {decided.map((a) => (
            <span key={a.id}>
              {a.status === "rejected" ? "Rejected" : a.status === "auto" ? "Done automatically" : "Approved"}: {KIND[a.kind].toLowerCase()}
              {a.edited ? " (edited)" : ""}
              {a.decided_by && a.status !== "auto" ? `, ${a.decided_by}` : ""}
            </span>
          ))}
        </div>
      )}
    </>
  );
}

function Card({ a }: { a: A }) {
  const [pending, start] = useTransition();
  const [body, setBody] = useState<string>(a.payload.body ?? "");
  const p = a.payload;
  return (
    <section className="approval" aria-label={`${KIND[a.kind]} waiting for approval`}>
      <div className="approval-h">
        <Bot size={14} aria-hidden /> <b>{KIND[a.kind]}</b> <span className="muted">drafted by the agent, waiting for you</span>
      </div>
      <div className="approval-b">
        {a.kind === "send_reply" && (
          <>
            <span className="muted small">To {p.to}</span>
            <textarea aria-label="Reply" value={body} onChange={(e) => setBody(e.target.value)} rows={Math.min(14, body.split("\n").length + 2)} maxLength={2500} style={{ border: "1px solid var(--line-2)", borderRadius: 6, padding: 10, lineHeight: 1.55, resize: "vertical" }} />
          </>
        )}
        {a.kind === "update_shipment" && (
          <>
            <span>
              <b>{p.pro}</b>: {a.reason}
            </span>
            <dl className="diff">
              {Object.entries(p.changes as Record<string, { from: string | null; to: string }>).map(([k, v]) => (
                <div key={k}>
                  <dt>{k === "note" ? "Add note" : k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())}</dt>
                  <dd>
                    {v.from && <del>{v.from}</del>}
                    <ins>{v.to}</ins>
                  </dd>
                </div>
              ))}
            </dl>
          </>
        )}
        {a.kind === "open_claim" && (
          <dl className="diff">
            <div><dt>Shipment</dt><dd>{p.pro}</dd></div>
            <div><dt>Type</dt><dd>{p.kind}</dd></div>
            <div><dt>What happened</dt><dd>{p.description}</dd></div>
            <div><dt>Claimed</dt><dd>{p.amount != null ? usd(p.amount) : "Not given yet"}</dd></div>
          </dl>
        )}
        {a.kind === "send_quote" && (
          <dl className="diff">
            <div><dt>For</dt><dd>{p.company}, {p.contact_email}</dd></div>
            <div><dt>Lane</dt><dd>{p.origin} to {p.destination}, {p.miles} mi</dd></div>
            <div><dt>Freight</dt><dd>{p.mode}, {p.pallets} pallets, {Number(p.weight_lb).toLocaleString()} lb{p.accessorials?.length ? `, ${p.accessorials.join(", ").replace(/_/g, " ")}` : ""}</dd></div>
            <div><dt>Price</dt><dd>{usd(p.linehaul)} linehaul + {usd(p.fuel)} fuel{p.extras ? ` + ${usd(p.extras)} extras` : ""} = <b>{usd(p.total)}</b></dd></div>
          </dl>
        )}
      </div>
      <div className="approval-f">
        <button className="btn go" disabled={pending || (a.kind === "send_reply" && body.trim().length < 10)} onClick={() => start(() => approve(a.id, a.kind === "send_reply" ? { body } : undefined))}>
          {a.kind === "send_reply" ? <Send size={14} aria-hidden /> : <Check size={14} aria-hidden />}
          {a.kind === "send_reply" ? "Approve and send" : a.kind === "send_quote" ? "Approve quote" : a.kind === "open_claim" ? "Open claim" : "Approve update"}
        </button>
        <button className="btn" disabled={pending} onClick={() => start(() => reject(a.id))}>
          Reject
        </button>
        {a.kind === "send_reply" && <small>Nothing is sent until you approve</small>}
      </div>
    </section>
  );
}

// ---------- composer and header actions ----------

export function Composer({ conversationId }: { conversationId: number }) {
  const [state, action, pending] = useActionState(reply.bind(null, conversationId), null);
  return (
    <form action={action} className="composer">
      <textarea name="body" aria-label="Write a reply or note" placeholder="Write your own reply, or an internal note" maxLength={4000} />
      {state && "error" in state && <p className="notice bad">{state.error}</p>}
      <div className="composer-f">
        <label className="check small">
          <input type="checkbox" name="note" /> Internal note
        </label>
        <button className="btn primary" style={{ marginLeft: "auto" }} disabled={pending}>
          {pending ? "Sending" : "Send"}
        </button>
      </div>
    </form>
  );
}

export function ConvActions({ id, status, assigned }: { id: number; status: string; assigned: string | null }) {
  const [pending, start] = useTransition();
  return (
    <>
      <button className="btn sm" disabled={pending} onClick={() => start(() => setConversation(id, { assign: !assigned }))}>
        {assigned ? <UserMinus size={14} aria-hidden /> : <UserPlus size={14} aria-hidden />} {assigned ? `${assigned.split(" ")[0]}, unassign` : "Assign to me"}
      </button>
      <button className="btn sm" disabled={pending} onClick={() => start(() => setConversation(id, { status: status === "done" ? "open" : "done" }))}>
        <CheckCheck size={14} aria-hidden /> {status === "done" ? "Reopen" : "Close"}
      </button>
    </>
  );
}
