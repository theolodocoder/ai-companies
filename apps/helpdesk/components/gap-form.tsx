"use client";

import { useActionState, useState, useTransition } from "react";
import { answerGap, dismissGap } from "@/lib/knowledge-actions";

export function GapForm({ id, question, audience }: { id: number; question: string; audience: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(answerGap.bind(null, id), null);
  const [dismissing, start] = useTransition();
  if (state && "ok" in state) return <p className="notice ok">{state.ok}</p>;
  return open ? (
    <form action={action} className="form" style={{ marginTop: 10 }}>
      <input type="hidden" name="question" value={question} />
      <label className="field">
        <span>Answer</span>
        <textarea name="answer" rows={3} required placeholder="Write the policy answer in plain words. The assistant will quote it." />
      </label>
      <label className="field" style={{ maxWidth: 260 }}>
        <span>Who can see it</span>
        <select name="audience" defaultValue={audience === "owner" ? "owner" : "tenant"}>
          <option value="tenant">Residents</option>
          <option value="owner">Owners</option>
          <option value="all">Everyone</option>
        </select>
      </label>
      {state && "error" in state && <p className="notice bad">{state.error}</p>}
      <div className="row-actions">
        <button className="btn primary" disabled={pending}>
          {pending ? "Adding" : "Add to knowledge base"}
        </button>
        <button type="button" className="btn ghost" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  ) : (
    <div className="row-actions" style={{ marginTop: 8 }}>
      <button className="btn sm primary" onClick={() => setOpen(true)}>
        Write an answer
      </button>
      <button className="btn sm ghost" disabled={dismissing} onClick={() => start(() => dismissGap(id))}>
        Dismiss
      </button>
    </div>
  );
}
