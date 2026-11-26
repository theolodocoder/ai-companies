"use client";

import { useActionState, useState } from "react";
import { addEvent } from "@/lib/actions";

export function EventForm({ pro }: { pro: string }) {
  const [state, action, pending] = useActionState(addEvent.bind(null, pro), null);
  const [kind, setKind] = useState("transit");
  return (
    <form action={action} className="form">
      <div className="grid2" style={{ gap: 10 }}>
        <label className="field">
          <span>Update</span>
          <select name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="transit">In transit</option>
            <option value="delay">Delay</option>
            <option value="exception">Exception</option>
            <option value="delivered">Delivered</option>
            <option value="note">Note only</option>
          </select>
        </label>
        <label className="field">
          <span>Location</span>
          <input name="location" required maxLength={80} placeholder="City, ST" />
        </label>
      </div>
      <label className="field">
        <span>Details</span>
        <input name="detail" required maxLength={300} placeholder="What happened" />
      </label>
      {kind === "delay" && (
        <label className="field">
          <span>New ETA</span>
          <input type="datetime-local" name="eta" />
        </label>
      )}
      {kind === "delivered" && (
        <label className="field">
          <span>Signed by</span>
          <input name="signed_by" maxLength={60} placeholder="Name on the POD" />
        </label>
      )}
      {state && "error" in state && <p className="notice bad">{state.error}</p>}
      {state && "ok" in state && <p className="notice ok">{state.ok}</p>}
      <div>
        <button className="btn primary" disabled={pending}>
          Add update
        </button>
      </div>
    </form>
  );
}
