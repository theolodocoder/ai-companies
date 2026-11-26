"use client";

import { useActionState, useTransition } from "react";
import { addToWaitlist, setWaitlist } from "@/lib/actions";

export function AddWaitlist({ patients, services, clinicians, today }: { patients: { id: string; name: string }[]; services: { id: string; name: string }[]; clinicians: { id: string; name: string }[]; today: string }) {
  const [state, action, pending] = useActionState(addToWaitlist, null);
  const week = new Date(`${today}T12:00:00Z`);
  week.setUTCDate(week.getUTCDate() + 7);
  return (
    <form action={action} className="form">
      <label className="field"><span>Patient</span><select name="patient_id" required>{patients.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.id})</option>)}</select></label>
      <label className="field"><span>Service</span><select name="service_id">{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label className="field"><span>Clinician</span><select name="clinician_id"><option value="">Anyone</option>{clinicians.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <div className="grid2" style={{ gap: 10 }}>
        <label className="field"><span>From</span><input type="date" name="earliest" defaultValue={today} min={today} /></label>
        <label className="field"><span>Until</span><input type="date" name="latest" defaultValue={week.toISOString().slice(0, 10)} min={today} /></label>
      </div>
      <label className="field"><span>Prefers</span><select name="preferred"><option value="any">Any time</option><option value="mornings">Mornings</option><option value="afternoons">Afternoons</option></select></label>
      <label className="field"><span>Note</span><input name="notes" maxLength={200} /></label>
      {state && "error" in state && <p className="notice bad">{state.error}</p>}
      {state && "ok" in state && <p className="notice ok">{state.ok}</p>}
      <div><button className="btn primary" disabled={pending}>Add to waitlist</button></div>
    </form>
  );
}

export function WaitActions({ id, status }: { id: number; status: string }) {
  const [pending, start] = useTransition();
  return (
    <span className="row-actions">
      {status === "offered" && <button className="btn sm" disabled={pending} onClick={() => start(() => setWaitlist(id, "waiting"))}>Back to waiting</button>}
      <button className="btn sm ghost" disabled={pending} onClick={() => start(() => setWaitlist(id, "removed"))}>Remove</button>
    </span>
  );
}
