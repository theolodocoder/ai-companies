"use client";

import { useActionState, useEffect, useMemo, useState, useTransition } from "react";
import { bookFromDesk, bookOnline, getSlots, rescheduleVisit } from "@/lib/actions";

type Svc = { id: string; name: string; minutes: number; price_usd: number; clinicians: string[] };
type Clin = { id: string; name: string; title: string };
type Pat = { id: string; name: string; phone: string; dob: string };
const clock = (t: string) => { const [h, m] = t.slice(11).split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };

export function SlotPicker({ date, setDate, service, clinician, value, onPick, minDate }: { date: string; setDate: (d: string) => void; service: string; clinician: string; value: { time: string; clinician: string } | null; onPick: (v: { time: string; clinician: string }) => void; minDate: string }) {
  const [slots, setSlots] = useState<{ clinician: string; name: string; time: string }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => {
    if (!service || !date) return;
    start(async () => {
      const r = await getSlots(date, service, clinician);
      setSlots("slots" in r ? r.slots ?? [] : []);
      setError("error" in r ? r.error ?? null : null);
    });
  }, [date, service, clinician]);
  const byClin = useMemo(() => {
    const m = new Map<string, { clinician: string; name: string; time: string }[]>();
    for (const s of slots ?? []) m.set(s.name, [...(m.get(s.name) ?? []), s]);
    return [...m.entries()];
  }, [slots]);
  return (
    <div className="form">
      <label className="field" style={{ maxWidth: 220 }}><span>Date</span><input type="date" min={minDate} value={date} onChange={(e) => setDate(e.target.value)} /></label>
      {pending && <p className="muted small" style={{ margin: 0 }}>Finding open times</p>}
      {error && <p className="notice small" style={{ margin: 0 }}>{error}</p>}
      {!pending && slots && !slots.length && !error && <p className="muted small" style={{ margin: 0 }}>No open times that day. Try another day.</p>}
      {!pending && byClin.map(([name, list]) => (
        <div key={name}>
          <b className="small" style={{ display: "block", marginBottom: 6 }}>{name}</b>
          <div className="slots">
            {list.map((s) => (
              <button type="button" key={s.time + s.clinician} className={`slot ${value?.time === s.time && value?.clinician === s.clinician ? "on" : ""}`} onClick={() => onPick({ time: s.time, clinician: s.clinician })}>
                {clock(s.time)}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function DeskBooking({ services, clinicians, patients, date: initialDate, today }: { services: Svc[]; clinicians: Clin[]; patients: Pat[]; date: string; today: string }) {
  const [state, action, pending] = useActionState(bookFromDesk, null);
  const [q, setQ] = useState("");
  const [patient, setPatient] = useState<string>("");
  const [service, setService] = useState("followup");
  const [clinician, setClinician] = useState("");
  const [date, setDate] = useState(initialDate);
  const [pick, setPick] = useState<{ time: string; clinician: string } | null>(null);
  const svc = services.find((s) => s.id === service);
  const matches = q.length >= 2 ? patients.filter((p) => `${p.name} ${p.phone} ${p.id}`.toLowerCase().includes(q.toLowerCase())).slice(0, 6) : [];
  const chosen = patients.find((p) => p.id === patient);
  return (
    <form action={action} className="grid2" style={{ gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.2fr)", alignItems: "start" }}>
      <input type="hidden" name="patient_id" value={patient} />
      <input type="hidden" name="service" value={service} />
      <input type="hidden" name="clinician" value={pick?.clinician ?? ""} />
      <input type="hidden" name="starts_at" value={pick?.time ?? ""} />
      <div className="stack">
        <div className="card card-b" style={{ paddingTop: 16 }}>
          <b style={{ display: "block", marginBottom: 10 }}>Patient</b>
          {chosen ? (
            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <span style={{ flex: 1 }}><b>{chosen.name}</b><span className="muted small" style={{ display: "block" }}>{chosen.id}, born {chosen.dob}, {chosen.phone}</span></span>
              <button type="button" className="btn sm ghost" onClick={() => setPatient("")}>Change</button>
            </div>
          ) : patient === "new" ? (
            <div className="form">
              <label className="field"><span>Full name</span><input name="name" required maxLength={80} /></label>
              <div className="grid2" style={{ gap: 10 }}>
                <label className="field"><span>Date of birth</span><input type="date" name="dob" required /></label>
                <label className="field"><span>Phone</span><input name="phone" required placeholder="(503) 555-0100" /></label>
              </div>
              <label className="field"><span>Email (optional)</span><input type="email" name="email" /></label>
              <button type="button" className="btn sm ghost" style={{ justifySelf: "start" }} onClick={() => setPatient("")}>Find an existing patient instead</button>
            </div>
          ) : (
            <div className="form">
              <label className="field"><span>Find a patient</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, phone or patient ID" autoFocus /></label>
              {matches.map((p) => (
                <button type="button" key={p.id} className="btn" style={{ justifyContent: "space-between" }} onClick={() => setPatient(p.id)}>
                  <span>{p.name}</span><span className="muted small">{p.id}, {p.phone}</span>
                </button>
              ))}
              <button type="button" className="btn sm" style={{ justifySelf: "start" }} onClick={() => setPatient("new")}>New patient</button>
            </div>
          )}
        </div>
        <div className="card card-b" style={{ paddingTop: 16 }}>
          <div className="form">
            <label className="field"><span>Service</span>
              <select value={service} onChange={(e) => (setService(e.target.value), setClinician(""), setPick(null))}>
                {services.map((s) => <option key={s.id} value={s.id}>{s.name}, {s.minutes} min, ${s.price_usd}</option>)}
              </select>
            </label>
            <label className="field"><span>Clinician</span>
              <select value={clinician} onChange={(e) => (setClinician(e.target.value), setPick(null))}>
                <option value="">Anyone who offers it</option>
                {clinicians.filter((c) => svc?.clinicians.includes(c.id)).map((c) => <option key={c.id} value={c.id}>{c.name}, {c.title}</option>)}
              </select>
            </label>
            <label className="field"><span>Note (optional)</span><input name="notes" maxLength={300} placeholder="For example, knee pain follow-up" /></label>
          </div>
        </div>
      </div>
      <div className="card card-b" style={{ paddingTop: 16 }}>
        <b style={{ display: "block", marginBottom: 10 }}>Time</b>
        <SlotPicker date={date} setDate={(d) => (setDate(d), setPick(null))} service={service} clinician={clinician} value={pick} onPick={setPick} minDate={today} />
        {state?.error && <p className="notice bad" style={{ marginTop: 12 }}>{state.error}</p>}
        <div style={{ marginTop: 16 }}>
          <button className="btn primary" disabled={pending || !pick || !patient}>{pending ? "Booking" : pick ? `Book ${clock(pick.time)}` : "Pick a time"}</button>
        </div>
      </div>
    </form>
  );
}

export function Reschedule({ id, service, clinician, label, date: initialDate, today }: { id: number; service: string; clinician: string; label: string; date: string; today: string }) {
  const [date, setDate] = useState(initialDate < today ? today : initialDate);
  const [pick, setPick] = useState<{ time: string; clinician: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="card card-b" style={{ paddingTop: 16, maxWidth: 760 }}>
      <p style={{ margin: "0 0 12px" }}>Move <b>{label}</b> to a new time. Same clinician and service.</p>
      <SlotPicker date={date} setDate={(d) => (setDate(d), setPick(null))} service={service} clinician={clinician} value={pick} onPick={setPick} minDate={today} />
      {msg && <p className="notice bad">{msg}</p>}
      <div style={{ marginTop: 16 }}>
        <button className="btn primary" disabled={pending || !pick} onClick={() => start(async () => { const r = await rescheduleVisit(id, pick!.time); if (r?.error) setMsg(r.error); })}>
          {pick ? `Move to ${clock(pick.time)}` : "Pick a time"}
        </button>
      </div>
    </div>
  );
}

export type Preset = { service: string; clinician: string; time: string };

export function OnlineBooking({ services, clinicians, today, preset }: { services: Svc[]; clinicians: Clin[]; today: string; preset?: Preset | null }) {
  const [state, action, pending] = useActionState(bookOnline, null);
  const [service, setService] = useState(preset?.service ?? "initial");
  const [clinician, setClinician] = useState(preset?.clinician ?? "");
  const [date, setDate] = useState(preset?.time.slice(0, 10) ?? today);
  const [pick, setPick] = useState<{ time: string; clinician: string } | null>(preset ? { time: preset.time, clinician: preset.clinician } : null);
  const svc = services.find((s) => s.id === service);
  if (state && "ok" in state) return <div className="card card-b" style={{ paddingTop: 18 }}><h2 style={{ marginTop: 0 }}>See you soon</h2><p>{state.ok}</p><button className="btn" onClick={() => location.reload()}>Book another visit</button></div>;
  return (
    <form action={action} className="stack">
      <input type="hidden" name="service" value={service} />
      <input type="hidden" name="clinician" value={pick?.clinician ?? ""} />
      <input type="hidden" name="starts_at" value={pick?.time ?? ""} />
      <div className="card card-b" style={{ paddingTop: 16 }}>
        <b style={{ display: "block", marginBottom: 10 }}>1. What do you need?</b>
        <div className="svc">
          {services.map((s) => (
            <button type="button" key={s.id} className={s.id === service ? "on" : undefined} onClick={() => (setService(s.id), setClinician(""), setPick(null))}>
              <span><b>{s.name}</b><span className="muted small" style={{ display: "block" }}>{s.minutes} minutes</span></span><b>${s.price_usd}</b>
            </button>
          ))}
        </div>
      </div>
      <div className="card card-b" style={{ paddingTop: 16 }}>
        <b style={{ display: "block", marginBottom: 10 }}>2. Pick a time</b>
        <label className="field" style={{ maxWidth: 320, marginBottom: 10 }}><span>With</span>
          <select value={clinician} onChange={(e) => (setClinician(e.target.value), setPick(null))}>
            <option value="">Whoever is available</option>
            {clinicians.filter((c) => svc?.clinicians.includes(c.id)).map((c) => <option key={c.id} value={c.id}>{c.name}, {c.title}</option>)}
          </select>
        </label>
        <SlotPicker date={date} setDate={(d) => (setDate(d), setPick(null))} service={service} clinician={clinician} value={pick} onPick={setPick} minDate={today} />
      </div>
      <div className="card card-b" style={{ paddingTop: 16 }}>
        <b style={{ display: "block", marginBottom: 10 }}>3. Your details</b>
        <div className="form">
          <label className="field"><span>Full name</span><input name="name" required maxLength={80} autoComplete="name" /></label>
          <div className="grid2" style={{ gap: 10 }}>
            <label className="field"><span>Date of birth</span><input type="date" name="dob" required /></label>
            <label className="field"><span>Mobile</span><input name="phone" required autoComplete="tel" /></label>
          </div>
          <label className="field"><span>Email (optional)</span><input type="email" name="email" autoComplete="email" /></label>
          <label className="field"><span>Anything we should know? (optional)</span><input name="notes" maxLength={300} /></label>
          {state && "error" in state && <p className="notice bad">{state.error}</p>}
          <div><button className="btn primary" disabled={pending || !pick}>{pending ? "Booking" : pick ? `Book ${clock(pick.time)}` : "Pick a time first"}</button></div>
        </div>
      </div>
    </form>
  );
}
