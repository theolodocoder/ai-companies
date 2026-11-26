"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { savePermissions } from "@/lib/actions";

export function CopyField({ label, value, multiline }: { label: string; value: string; multiline?: boolean }) {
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
export function ToolRunner({ mcpUrl, date }: { mcpUrl: string; date: string }) {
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


export type LogRow = { id: number; at: string; client: string; tool: string; ok: boolean; summary: string };

/** Live feed of MCP tool calls, including the ones the clinic refused. */
export function Activity({ initial }: { initial: LogRow[] }) {
  const [log, setLog] = useState(initial);
  const [fresh, setFresh] = useState<number[]>([]);
  const last = useRef(initial[0]?.id ?? 0);
  useEffect(() => {
    const t = setInterval(async () => {
      if (document.hidden) return;
      const rows: LogRow[] = await fetch(`/api/activity?after=${last.current}`).then((r) => (r.ok ? r.json() : []), () => []);
      if (!rows.length) return;
      last.current = rows[0].id;
      setLog((l) => [...rows, ...l].slice(0, 40));
      setFresh(rows.map((r) => r.id));
    }, 4000);
    return () => clearInterval(t);
  }, []);
  if (!log.length) return <p className="muted small" style={{ margin: 0 }}>No assistant has connected yet. Calls show up here live, including the ones the clinic refuses.</p>;
  return (
    <ul className="feed">
      {log.map((l) => (
        <li key={l.id} className={`${l.ok ? "" : "err"} ${fresh.includes(l.id) ? "fresh" : ""}`}>
          <code>{l.tool}</code>
          <span>{l.summary}</span>
          <small>{l.client}, {new Date(l.at).toLocaleTimeString("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit", second: "2-digit" })}</small>
        </li>
      ))}
    </ul>
  );
}

const PERMS: [keyof Perms, string, string][] = [
  ["read", "See the schedule and patients", "list_services, list_clinicians, find_patient, get_availability, list_appointments"],
  ["book", "Book and reschedule", "create_patient, book_appointment, reschedule_appointment"],
  ["cancel", "Cancel appointments", "cancel_appointment"],
];
type Perms = { read: boolean; book: boolean; cancel: boolean };

export function Permissions({ initial }: { initial: Perms }) {
  const [p, setP] = useState(initial);
  const [pending, start] = useTransition();
  return (
    <div style={{ display: "grid", gap: 10 }}>
      {PERMS.map(([k, label, tools]) => (
        <label key={k} className="check" style={{ alignItems: "center" }}>
          <input type="checkbox" checked={p[k]} disabled={pending} onChange={(e) => { const n = { ...p, [k]: e.target.checked }; setP(n); start(() => savePermissions(n)); }} />
          <span><b style={{ display: "block", fontSize: 13.5 }}>{label}</b><code className="muted" style={{ fontSize: 11.5 }}>{tools}</code></span>
        </label>
      ))}
      <p className="muted small" style={{ margin: 0 }}>Checked by the MCP server on every call. A blocked call returns a plain refusal the assistant can pass on.</p>
    </div>
  );
}
