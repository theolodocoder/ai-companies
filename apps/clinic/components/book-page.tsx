"use client";

import { useRef, useState } from "react";
import { Sparkles, CalendarPlus } from "lucide-react";
import { OnlineBooking, type Preset } from "./booking-form";

type Msg = { role: "user" | "model"; text: string; suggestions?: Record<string, string>[] };
type Svc = { id: string; name: string; minutes: number; price_usd: number; clinicians: string[] };
type Clin = { id: string; name: string; title: string };
const clock = (t: string) => { const [h, m] = t.slice(11).split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };
const dayOf = (t: string) => new Date(`${t.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

export function BookPage({ services, clinicians, today }: { services: Svc[]; clinicians: Clin[]; today: string }) {
  const [preset, setPreset] = useState<Preset | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([{ role: "model", text: "Hi, I can help you find the right appointment and a time that works. What's going on?" }]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);

  async function send(text: string) {
    text = text.trim();
    if (!text || busy) return;
    const next: Msg[] = [...msgs, { role: "user", text }];
    setMsgs(next);
    setDraft("");
    setBusy(true);
    try {
      const res = await fetch("/api/assistant", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messages: next.slice(-14).map(({ role, text }) => ({ role, text: text.slice(0, 600) })) }) });
      const j = await res.json().catch(() => ({}));
      const reply = res.status === 429 ? "I'm busy right now. Try again in a minute, or use the booking form." : !res.ok ? (j.error ?? "Something went wrong. You can still book with the form.") : j.reply;
      setMsgs((m) => [...m, { role: "model", text: reply, suggestions: j.suggestions }]);
    } catch {
      setMsgs((m) => [...m, { role: "model", text: "I couldn't connect. You can still book with the form." }]);
    }
    setBusy(false);
    setTimeout(() => end.current?.scrollIntoView({ behavior: "smooth", block: "end" }), 50);
  }

  function choose(s: Record<string, string>) {
    setPreset({ service: s.service_id, clinician: s.clinician_id, time: s.starts_at });
    setTimeout(() => form.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }

  return (
    <main className="public-main">
      <div ref={form}>
        <h1>Book a visit</h1>
        <p className="muted" style={{ margin: "0 0 18px" }}>Physiotherapy and sports massage in the Pearl District. Pick a service and a time, or ask our assistant.</p>
        <OnlineBooking key={JSON.stringify(preset)} services={services} clinicians={clinicians} today={today} preset={preset} />
      </div>
      <aside className="card chat" style={{ position: "sticky", top: 16 }} aria-label="Booking assistant">
        <div className="card-h" style={{ borderBottom: "1px solid var(--line)" }}>
          <span className="av" style={{ background: "var(--plum)", color: "var(--blush)" }}><Sparkles size={15} aria-hidden /></span>
          <span><b style={{ display: "block", fontSize: 14 }}>Booking assistant</b><span className="muted small">Finds the right visit and open times</span></span>
        </div>
        <div className="chat-b">
          {msgs.map((m, i) => (
            <div key={i} style={{ display: "grid", gap: 6 }}>
              <div className={`bubble ${m.role === "user" ? "me" : "ai"}`}>{m.text}</div>
              {m.suggestions?.map((s, j) => (
                <div key={j} className="suggest">
                  <CalendarPlus size={16} aria-hidden />
                  <span style={{ flex: 1 }}><b>{dayOf(s.starts_at)}, {clock(s.starts_at)}</b><span className="muted small" style={{ display: "block" }}>{s.service_name ?? s.service_id} with {s.clinician_name ?? s.clinician_id}</span></span>
                  <button className="btn sm primary" onClick={() => choose(s)}>Book this</button>
                </div>
              ))}
            </div>
          ))}
          {busy && <div className="bubble ai muted">Checking the schedule</div>}
          {msgs.length === 1 && (
            <div className="starters" style={{ display: "grid", gap: 6 }}>
              {["I sprained my ankle last week", "Massage this Saturday afternoon?", "What does an initial assessment cost?"].map((s) => (
                <button key={s} className="btn sm" style={{ justifyContent: "flex-start" }} onClick={() => send(s)}>{s}</button>
              ))}
            </div>
          )}
          <div ref={end} />
        </div>
        <form className="chat-f" onSubmit={(e) => (e.preventDefault(), send(draft))}>
          <label htmlFor="ask" className="sr">Ask the assistant</label>
          <input id="ask" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={600} placeholder="Ask about services or times" />
          <button className="btn primary" disabled={busy || !draft.trim()}>Send</button>
        </form>
      </aside>
    </main>
  );
}
