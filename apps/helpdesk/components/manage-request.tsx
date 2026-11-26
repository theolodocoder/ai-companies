"use client";

import { useActionState, useState, useTransition } from "react";
import { Sparkles } from "lucide-react";
import { retriage, updateRequest } from "@/lib/maintenance-actions";

const TECHS = ["Rosa (plumbing)", "Dev (maintenance)", "Appliance vendor", "Pest control vendor", "Front desk", "Electrical vendor", "Locksmith vendor"];

type M = { number: number; status: string; urgency: string; category: string; assigned_to: string | null; visit_window: string | null };

export function UpdateForm({ m, suggested }: { m: M; suggested?: string }) {
  const [state, action, pending] = useActionState(updateRequest.bind(null, m.number), null);
  return (
    <form action={action} className="form">
      <div className="grid2" style={{ gap: 12 }}>
        <label className="field">
          <span>Status</span>
          <select name="status" defaultValue={m.status}>
            <option value="new">New</option>
            <option value="scheduled">Scheduled</option>
            <option value="in_progress">In progress</option>
            <option value="waiting_parts">Waiting on parts</option>
            <option value="done">Done</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </label>
        <label className="field">
          <span>Urgency</span>
          <select name="urgency" defaultValue={m.urgency}>
            <option value="emergency">Emergency (4 h)</option>
            <option value="urgent">Urgent (24 h)</option>
            <option value="routine">Routine (5 business days)</option>
          </select>
        </label>
        <label className="field">
          <span>Type</span>
          <select name="category" defaultValue={m.category}>
            <option value="plumbing">Plumbing</option>
            <option value="electrical">Electrical</option>
            <option value="heating_cooling">Heating and cooling</option>
            <option value="appliance">Appliance</option>
            <option value="pest">Pests</option>
            <option value="locks_access">Locks and access</option>
            <option value="structural">Doors, windows, walls</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label className="field">
          <span>Assigned to</span>
          <input name="assigned_to" list="techs" defaultValue={m.assigned_to ?? ""} placeholder={suggested ? `Suggested: ${suggested}` : "Choose or type"} />
          <datalist id="techs">
            {TECHS.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </label>
      </div>
      <label className="field">
        <span>Visit window</span>
        <input name="visit_window" defaultValue={m.visit_window ?? ""} placeholder="For example, Thursday 10 am to 12 pm" />
      </label>
      <label className="field">
        <span>Message</span>
        <textarea name="note" rows={3} placeholder="Update for the resident, or an internal note" />
      </label>
      <label className="check">
        <input type="checkbox" name="internal" /> Staff only (the resident won&apos;t see this note)
      </label>
      {state && "error" in state && <p className="notice bad">{state.error}</p>}
      {state && "ok" in state && <p className="notice ok">{state.ok}</p>}
      <div>
        <button className="btn primary" disabled={pending}>
          {pending ? "Saving" : "Save"}
        </button>
      </div>
    </form>
  );
}

export function RetriageButton({ number, label }: { number: number; label: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <button className="btn" disabled={pending} onClick={() => start(async () => setMsg((await retriage(number)) ?? null))}>
        <Sparkles size={14} aria-hidden /> {pending ? "Triaging" : label}
      </button>
      {msg && <p className="notice small">{msg}</p>}
    </div>
  );
}
