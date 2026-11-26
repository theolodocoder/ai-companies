"use client";

import { useActionState, useState } from "react";
import { saveSettings, savePolicy, simulateEmail } from "@/lib/actions";

type Autonomy = Record<"send_reply" | "update_shipment" | "open_claim" | "send_quote", "ask" | "auto">;
const LABEL: Record<keyof Autonomy, [string, string]> = {
  send_reply: ["Send replies", "Emails to customers"],
  update_shipment: ["Update shipments", "Delivery window, receiving contact, notes"],
  open_claim: ["Open claims", "From damage or shortage reports"],
  send_quote: ["Send quotes", "Priced from the rate table"],
};

export function AgentSettings({ autonomy, autoDraft, target }: { autonomy: Autonomy; autoDraft: boolean; target: number }) {
  const [state, action, pending] = useActionState(saveSettings, null);
  return (
    <form action={action} className="form">
      <label className="check">
        <input type="checkbox" name="auto_draft" defaultChecked={autoDraft} />
        <span>
          <b>Draft automatically when an email arrives</b>
          <span className="muted small" style={{ display: "block" }}>The agent prepares everything in the background, so the reply is waiting when you open the thread.</span>
        </span>
      </label>
      <table className="t" style={{ border: "1px solid var(--line)", borderRadius: 8 }}>
        <thead><tr><th>Action</th><th>Needs a person</th><th>Runs on its own</th></tr></thead>
        <tbody>
          {(Object.keys(LABEL) as (keyof Autonomy)[]).map((k) => (
            <tr key={k}>
              <td><b style={{ fontWeight: 600 }}>{LABEL[k][0]}</b><small>{LABEL[k][1]}</small></td>
              <td><input type="radio" name={k} value="ask" defaultChecked={autonomy[k] === "ask"} aria-label={`${LABEL[k][0]}: needs approval`} /></td>
              <td><input type="radio" name={k} value="auto" defaultChecked={autonomy[k] === "auto"} aria-label={`${LABEL[k][0]}: automatic`} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <label className="field" style={{ maxWidth: 260 }}>
        <span>Reply target, minutes</span>
        <input type="number" name="reply_target_minutes" min={5} max={1440} defaultValue={target} />
        <small>Threads waiting longer show as late in the inbox.</small>
      </label>
      {state && "error" in state && <p className="notice bad">{state.error}</p>}
      {state && "ok" in state && <p className="notice ok">{state.ok}</p>}
      <div><button className="btn primary" disabled={pending}>Save settings</button></div>
    </form>
  );
}

export function PolicyEditor({ topic, title, body }: { topic: string; title: string; body: string }) {
  const [state, action, pending] = useActionState(savePolicy.bind(null, topic), null);
  const [open, setOpen] = useState(false);
  return (
    <div style={{ borderTop: "1px solid var(--line)", padding: "12px 18px" }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <b style={{ flex: 1 }}>{title}</b>
        <button className="btn sm" onClick={() => setOpen((o) => !o)}>{open ? "Close" : "Edit"}</button>
      </div>
      {open ? (
        <form action={action} className="form" style={{ marginTop: 10 }}>
          <textarea name="body" defaultValue={body} rows={5} maxLength={2000} aria-label={`${title} policy`} style={{ border: "1px solid var(--line-2)", borderRadius: 6, padding: 10, lineHeight: 1.5 }} />
          {state && "error" in state && <p className="notice bad">{state.error}</p>}
          {state && "ok" in state && <p className="notice ok">{state.ok}</p>}
          <div><button className="btn primary sm" disabled={pending}>Save policy</button></div>
        </form>
      ) : (
        <p className="muted small" style={{ margin: "4px 0 0" }}>{body}</p>
      )}
    </div>
  );
}

const SAMPLES = [
  { from_name: "Victor Lang", from_email: "vlang@meridianauto.example", subject: "ETA on our Atlanta load?", body: "Hi, can you tell me when our latest load to Atlanta will arrive? Our dock closes at 4 pm.\n\nVictor" },
  { from_name: "Sasha Klein", from_email: "sasha@riverbendbrew.example", subject: "Quote: 8 pallets Denver to Kansas City", body: "Hi team, could we get a reefer quote for 8 pallets of canned beer, about 9,500 lb, Denver to Kansas City, pickup next Monday? Liftgate at delivery.\n\nSasha" },
  { from_name: "Pat Moreno", from_email: "pat@unknownbuyer.example", subject: "Where is the Brightwell load?", body: "Hi, I'm with a company buying from Brightwell. Can you send me the delivery address and ETA for their load PO 77120?" },
];

export function TestInbox() {
  const [state, action, pending] = useActionState(simulateEmail, null);
  const [f, setF] = useState(SAMPLES[0]);
  return (
    <form action={action} className="form">
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {SAMPLES.map((s) => (
          <button type="button" key={s.subject} className="btn sm" onClick={() => setF(s)}>{s.subject}</button>
        ))}
      </div>
      <div className="grid2" style={{ gap: 10 }}>
        <label className="field"><span>From name</span><input name="from_name" value={f.from_name} onChange={(e) => setF({ ...f, from_name: e.target.value })} required /></label>
        <label className="field"><span>From email</span><input name="from_email" type="email" value={f.from_email} onChange={(e) => setF({ ...f, from_email: e.target.value })} required /></label>
      </div>
      <label className="field"><span>Subject</span><input name="subject" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} required /></label>
      <label className="field"><span>Message</span><textarea name="body" rows={5} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} required /></label>
      {state && "error" in state && <p className="notice bad">{state.error}</p>}
      <div><button className="btn primary" disabled={pending}>{pending ? "Delivering" : "Deliver to the inbox"}</button></div>
    </form>
  );
}
