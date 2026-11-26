"use client";

import { useActionState, useState } from "react";
import { portalRequest } from "@/lib/actions";
import { CITIES } from "@/lib/rates";

export function RequestForm({ about }: { about?: string }) {
  const [state, action, pending] = useActionState(portalRequest, null);
  return (
    <form action={action} className="form">
      <label className="field"><span>Subject</span><input name="subject" required maxLength={140} defaultValue={about ? `Question about ${about}` : ""} placeholder="For example, change delivery window for PO 77131" /></label>
      <label className="field"><span>Message</span><textarea name="body" required rows={5} maxLength={3000} placeholder="Tell us what you need. Include the PO or PRO number if it's about a shipment." /></label>
      {state?.error && <p className="notice bad">{state.error}</p>}
      <div><button className="btn primary" disabled={pending}>{pending ? "Sending" : "Send to Kestrel ops"}</button></div>
    </form>
  );
}

export function QuoteRequestForm() {
  const [state, action, pending] = useActionState(portalRequest, null);
  const cities = Object.keys(CITIES);
  const [f, setF] = useState({ origin: "Memphis, TN", destination: "Atlanta, GA", mode: "FTL", pallets: "18", weight: "24000", date: "", liftgate: false });
  const subject = `Quote: ${f.pallets} pallets ${f.origin.split(",")[0]} to ${f.destination.split(",")[0]}`;
  const body = `Please quote ${f.mode === "Reefer" ? "a reefer" : `an ${f.mode}`} load: ${f.pallets} pallets, about ${Number(f.weight).toLocaleString()} lb, ${f.origin} to ${f.destination}${f.date ? `, pickup ${f.date}` : ""}.${f.liftgate ? " Liftgate needed at delivery." : ""}`;
  return (
    <form action={action} className="form">
      <input type="hidden" name="subject" value={subject} />
      <input type="hidden" name="body" value={body} />
      <div className="grid2" style={{ gap: 10 }}>
        <label className="field"><span>From</span><select value={f.origin} onChange={(e) => setF({ ...f, origin: e.target.value })}>{cities.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="field"><span>To</span><select value={f.destination} onChange={(e) => setF({ ...f, destination: e.target.value })}>{cities.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="field"><span>Service</span><select value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}><option>FTL</option><option>LTL</option><option>Reefer</option></select></label>
        <label className="field"><span>Pickup date</span><input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
        <label className="field"><span>Pallets</span><input type="number" min={1} max={26} value={f.pallets} onChange={(e) => setF({ ...f, pallets: e.target.value })} /></label>
        <label className="field"><span>Weight, lb</span><input type="number" min={100} max={44000} value={f.weight} onChange={(e) => setF({ ...f, weight: e.target.value })} /></label>
      </div>
      <label className="check"><input type="checkbox" checked={f.liftgate} onChange={(e) => setF({ ...f, liftgate: e.target.checked })} /> Liftgate at delivery</label>
      {state?.error && <p className="notice bad">{state.error}</p>}
      <div><button className="btn primary" disabled={pending}>{pending ? "Sending" : "Request quote"}</button></div>
    </form>
  );
}
