"use client";

import { useActionState } from "react";
import { saveClinicSettings } from "@/lib/actions";

export function ClinicSettings({ hours, offers }: { hours: number; offers: boolean }) {
  const [state, action, pending] = useActionState(saveClinicSettings, null);
  return (
    <form action={action} className="form">
      <label className="field" style={{ maxWidth: 260 }}><span>Send reminders, hours before</span><input type="number" name="reminder_hours" min={2} max={72} defaultValue={hours} /></label>
      <label className="check"><input type="checkbox" name="waitlist_offers" defaultChecked={offers} /><span><b>Offer cancelled slots to the waitlist</b><span className="muted small" style={{ display: "block" }}>First suitable person gets a text or email straight away.</span></span></label>
      {state && "error" in state && <p className="notice bad">{state.error}</p>}
      {state && "ok" in state && <p className="notice ok">{state.ok}</p>}
      <div><button className="btn primary" disabled={pending}>Save</button></div>
    </form>
  );
}
