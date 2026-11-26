"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

export type Clin = { id: string; name: string; title: string; focus: string; days: number[]; start_hour: number; end_hour: number };
export type Appt = { id: number; clinician_id: string; booked_by: string; notes: string; patient: string; service: string; start_min: number; minutes: number; updated_at: string };
export type LogRow = { id: number; at: string; client: string; tool: string; ok: boolean; summary: string };

const OPEN = 8 * 60;
const CLOSE = 18 * 60;
const PX = 1.3; // pixels per minute
const TZ = "America/Los_Angeles";

const clock = (m: number) => `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, "0")}${m < 720 ? " am" : " pm"}`;
const ago = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit", second: "2-digit" });
const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const dayTitle = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });

const TOOLS: { name: string; does: string; write?: boolean }[] = [
  { name: "find_patient", does: "Search patients by name, phone or email" },
  { name: "create_patient", does: "Register a new patient", write: true },
  { name: "list_clinicians", does: "Who works when, and what they offer" },
  { name: "list_services", does: "Appointment types, length and price" },
  { name: "get_availability", does: "Open times for a service on a date" },
  { name: "list_appointments", does: "The schedule for a day" },
  { name: "book_appointment", does: "Book, with every clinic rule checked", write: true },
  { name: "reschedule_appointment", does: "Move a booking to a new time", write: true },
  { name: "cancel_appointment", does: "Cancel with a reason", write: true },
];

export function FrontDesk({ date, today, dow, mcpUrl, clinicians, appts, log: initialLog }: { date: string; today: string; dow: number; mcpUrl: string; clinicians: Clin[]; appts: Appt[]; log: LogRow[] }) {
  const router = useRouter();
  const [log, setLog] = useState(initialLog);
  const [fresh, setFresh] = useState<number[]>([]);
  const lastId = useRef(initialLog[0]?.id ?? 0);
  const [tab, setTab] = useState<"claude" | "desktop" | "try">("claude");

  // Poll for new MCP calls, and redraw the schedule when an assistant changes something.
  useEffect(() => {
    const t = setInterval(async () => {
      if (document.hidden) return;
      const rows: LogRow[] = await fetch(`/api/activity?after=${lastId.current}`).then((r) => (r.ok ? r.json() : []), () => []);
      if (!rows.length) return;
      lastId.current = rows[0].id;
      setLog((l) => [...rows, ...l].slice(0, 30));
      setFresh(rows.map((r) => r.id));
      if (rows.some((r) => r.ok && /^(book|reschedule|cancel)/.test(r.tool))) router.refresh();
    }, 4000);
    return () => clearInterval(t);
  }, [router]);

  const working = clinicians.filter((c) => c.days.includes(dow));
  const go = (d: string) => router.push(d === today ? "/" : `/?date=${d}`);

  return (
    <div className="shell">
      <header className="top">
        <div className="brand">
          <Fern />
          <span>
            <b>Fernhill</b>
            <small>Physiotherapy</small>
          </span>
        </div>
        <span className="place">Front desk, Pearl District</span>
        <span className="sandbox" title="This workspace uses sample data">Sandbox</span>
      </header>

      <main className="cols">
        <section className="day" aria-label="Schedule">
          <div className="day-head">
            <h1>{dayTitle(date)}</h1>
            <div className="pager">
              <button onClick={() => go(addDays(date, -1))} aria-label="Previous day">
                ‹
              </button>
              <button onClick={() => go(today)} disabled={date === today}>
                Today
              </button>
              <button onClick={() => go(addDays(date, 1))} aria-label="Next day">
                ›
              </button>
            </div>
            <span className="count">{appts.length} booked</span>
          </div>

          <div className="board" style={{ ["--cols" as string]: clinicians.length }}>
            <div className="corner" />
            {clinicians.map((c) => (
              <div key={c.id} className={`who ${c.days.includes(dow) ? "" : "off"}`}>
                <b>
                  {c.name}, {c.title}
                </b>
                <small>{c.days.includes(dow) ? c.focus : "Not in today"}</small>
              </div>
            ))}
            <div className="times" style={{ height: (CLOSE - OPEN) * PX }}>
              {Array.from({ length: (CLOSE - OPEN) / 60 + 1 }, (_, i) => (
                <span key={i} style={{ top: i * 60 * PX }}>
                  {clock(OPEN + i * 60)}
                </span>
              ))}
            </div>
            {clinicians.map((c) => {
              const on = c.days.includes(dow);
              return (
                <div key={c.id} className={`lane ${on ? "" : "off"}`} style={{ height: (CLOSE - OPEN) * PX }}>
                  {on && (
                    <>
                      <div className="closed" style={{ top: 0, height: (c.start_hour * 60 - OPEN) * PX }} />
                      <div className="closed" style={{ top: (c.end_hour * 60 - OPEN) * PX, bottom: 0 }} />
                      <div className="lunch" style={{ top: (12 * 60 - OPEN) * PX, height: 60 * PX }}>
                        <span>Lunch</span>
                      </div>
                    </>
                  )}
                  {appts
                    .filter((a) => a.clinician_id === c.id)
                    .map((a) => {
                      const ai = a.booked_by !== "Front desk";
                      return (
                        <div key={a.id} className={`appt ${ai ? "ai" : ""} ${a.minutes <= 30 ? "short" : ""}`} style={{ top: (a.start_min - OPEN) * PX, height: a.minutes * PX - 2 }} title={`${a.patient}, ${a.service}${a.notes ? `\n${a.notes}` : ""}`}>
                          <b>{a.patient}</b>
                          <span>
                            {clock(a.start_min)} {a.service}
                          </span>
                          {ai && <em>Booked by {a.booked_by}</em>}
                        </div>
                      );
                    })}
                </div>
              );
            })}
          </div>
          {!working.length && <p className="closed-day">The clinic is closed on this day.</p>}
        </section>

        <aside className="side" aria-label="AI assistant access">
          <section className="card connect">
            <h2>Connect an AI assistant</h2>
            <p>Give Claude or any MCP client access to this clinic&apos;s schedule. It can find patients, check open times and book, and every rule is checked by the clinic, not the assistant.</p>
            <CopyField label="Your private MCP URL" value={mcpUrl} />
            <div className="tabs" role="tablist">
              <button role="tab" aria-selected={tab === "claude"} onClick={() => setTab("claude")}>
                Claude
              </button>
              <button role="tab" aria-selected={tab === "desktop"} onClick={() => setTab("desktop")}>
                Claude Desktop config
              </button>
              <button role="tab" aria-selected={tab === "try"} onClick={() => setTab("try")}>
                Try a tool here
              </button>
            </div>
            {tab === "claude" && (
              <ol className="steps">
                <li>In Claude, open Settings, then Connectors.</li>
                <li>Choose Add custom connector, name it Fernhill, and paste the URL above.</li>
                <li>Ask: &ldquo;Book Priya Nair for a follow-up with Hannah next Tuesday morning.&rdquo; Watch the schedule.</li>
              </ol>
            )}
            {tab === "desktop" && (
              <>
                <p className="small">Add this to claude_desktop_config.json (Settings, Developer, Edit config), then restart Claude Desktop. Needs Node.js.</p>
                <CopyField
                  multiline
                  label="claude_desktop_config.json"
                  value={JSON.stringify({ mcpServers: { fernhill: { command: "npx", args: ["-y", "mcp-remote", mcpUrl] } } }, null, 2)}
                />
              </>
            )}
            {tab === "try" && <ToolRunner mcpUrl={mcpUrl} date={date === today ? addDays(today, 1) : date} />}
          </section>

          <section className="card">
            <h2>Activity</h2>
            {log.length ? (
              <ul className="feed">
                {log.map((l) => (
                  <li key={l.id} className={`${l.ok ? "" : "err"} ${fresh.includes(l.id) ? "fresh" : ""}`}>
                    <code>{l.tool}</code>
                    <span>{l.summary}</span>
                    <small>
                      {l.client}, {ago(l.at)}
                    </small>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="small">No assistant has connected yet. Calls show up here live, including the ones the clinic refuses.</p>
            )}
          </section>

          <section className="card">
            <h2>Tools</h2>
            <ul className="tools">
              {TOOLS.map((t) => (
                <li key={t.name}>
                  <code>{t.name}</code>
                  <span>{t.does}</span>
                  {t.write && <em>Changes data</em>}
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </main>
      <footer className="foot">Fernhill Physiotherapy is a fictional clinic. This is a portfolio project by Promise Okafor, built with sample data.</footer>
    </div>
  );
}

function CopyField({ label, value, multiline }: { label: string; value: string; multiline?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="copy">
      <span className="lbl">{label}</span>
      <div className={`copy-box ${multiline ? "multi" : ""}`}>
        {multiline ? <pre>{value}</pre> : <code>{value}</code>}
        <button
          onClick={async () => {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

/** A tiny MCP client in the browser: sends real JSON-RPC tools/call requests to the same endpoint Claude uses. */
function ToolRunner({ mcpUrl, date }: { mcpUrl: string; date: string }) {
  const examples: Record<string, unknown> = {
    get_availability: { date, service_id: "followup", clinician_id: "hruiz" },
    find_patient: { query: "priya" },
    book_appointment: { patient_id: "P-003", clinician_id: "hruiz", service_id: "followup", starts_at: `${date}T16:15`, notes: "Knee pain follow-up" },
    list_appointments: { date },
    list_services: {},
  };
  const [tool, setTool] = useState("get_availability");
  const [args, setArgs] = useState(JSON.stringify(examples.get_availability, null, 2));
  const [out, setOut] = useState<{ text: string; error: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    setOut(null);
    try {
      const parsed = JSON.parse(args);
      const res = await fetch(mcpUrl, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "x-mcp-client": "Tool runner" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: tool, arguments: parsed } }),
      });
      const j = await res.json();
      if (j.error) setOut({ text: j.error.message, error: true });
      else setOut({ text: j.result.content.map((c: { text: string }) => c.text).join("\n"), error: !!j.result.isError });
    } catch (e) {
      setOut({ text: e instanceof SyntaxError ? "Arguments must be valid JSON." : "Couldn't reach the MCP server.", error: true });
    }
    setBusy(false);
  }

  return (
    <div className="runner">
      <label>
        <span className="lbl">Tool</span>
        <select
          value={tool}
          onChange={(e) => {
            setTool(e.target.value);
            setArgs(JSON.stringify(examples[e.target.value] ?? {}, null, 2));
            setOut(null);
          }}
        >
          {Object.keys(examples).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      <label>
        <span className="lbl">Arguments</span>
        <textarea value={args} onChange={(e) => setArgs(e.target.value)} rows={6} spellCheck={false} />
      </label>
      <button className="run" onClick={run} disabled={busy}>
        {busy ? "Calling" : "Call tool"}
      </button>
      {out && <pre className={`out ${out.error ? "error" : ""}`}>{out.text}</pre>}
    </div>
  );
}

const Fern = () => (
  <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden>
    <rect width="32" height="32" rx="8" fill="var(--plum)" />
    <path d="M16 27V7" stroke="var(--blush)" strokeWidth="1.8" strokeLinecap="round" />
    <path d="M16 10c-3-1-5-.5-7 1 2 1 4 1.2 7 0zm0 5c-3.5-1-6-.5-8.5 1.3 2.5 1.2 5 1.2 8.5-.2zm0 5c-3-1-5-.5-7 1 2 1 4 1.2 7 0zM16 10c3-1 5-.5 7 1-2 1-4 1.2-7 0zm0 5c3.5-1 6-.5 8.5 1.3-2.5 1.2-5 1.2-8.5-.2zm0 5c3-1 5-.5 7 1-2 1-4 1.2-7 0z" fill="var(--blush)" />
  </svg>
);
