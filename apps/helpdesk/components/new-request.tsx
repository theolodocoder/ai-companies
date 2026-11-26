"use client";

import { useActionState } from "react";
import { createRequest } from "@/lib/maintenance-actions";

export function NewRequestForm() {
  const [state, action, pending] = useActionState(createRequest, null);
  return (
    <form action={action} className="form">
      <label className="field">
        <span>What needs fixing?</span>
        <input name="title" maxLength={80} required placeholder="For example, kitchen sink leaking" />
      </label>
      <label className="field">
        <span>Describe the problem</span>
        <textarea name="description" rows={5} maxLength={1500} required placeholder="What's happening, since when, and anything you've tried" />
      </label>
      <label className="field">
        <span>Where in the apartment</span>
        <input name="location" maxLength={60} placeholder="Kitchen, bathroom, bedroom..." />
      </label>
      <label className="check">
        <input type="checkbox" name="entry_ok" defaultChecked />
        <span>A technician can come in if I&apos;m not home (Maintenance Policy, section 5)</span>
      </label>
      {state?.error && <p className="notice bad">{state.error}</p>}
      <div>
        <button className="btn primary" disabled={pending}>
          {pending ? "Sending and checking urgency" : "Send request"}
        </button>
      </div>
    </form>
  );
}
