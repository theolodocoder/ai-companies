"use client";

import { useActionState } from "react";
import { saveSettings } from "@/lib/review";

export function SettingsForm({ minConfidence, autoApprove }: { minConfidence: number; autoApprove: boolean }) {
  const [state, action, pending] = useActionState(saveSettings, null);
  return (
    <form action={action} className="form">
      <label className="field" style={{ maxWidth: 280 }}>
        <span>Send fields to review below this confidence</span>
        <input type="number" name="min_confidence" min={50} max={99} defaultValue={Math.round(minConfidence * 100)} />
        <small>Percent. Fields the AI is less sure about than this are flagged for a person.</small>
      </label>
      <label className="check">
        <input type="checkbox" name="auto_approve" defaultChecked={autoApprove} />
        <span>
          <b>Approve clean documents automatically</b>
          <span className="muted small" style={{ display: "block" }}>When every check passes and nothing is low confidence or a possible duplicate. Off means a person approves everything (vendor rules can still auto-approve trusted vendors).</span>
        </span>
      </label>
      {state && "error" in state && <p className="notice bad">{state.error}</p>}
      {state && "ok" in state && <p className="notice ok">{state.ok}</p>}
      <div><button className="btn primary" disabled={pending}>Save</button></div>
    </form>
  );
}
