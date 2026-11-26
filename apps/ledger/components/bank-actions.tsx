"use client";

import { useState, useTransition } from "react";
import { matchNow, requestReceipt, setTransaction } from "@/lib/review";

export function MatchNow({ client }: { client: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
      {msg && <span className="muted small">{msg}</span>}
      <button className="btn" disabled={pending} onClick={() => start(async () => { const n = await matchNow(client); setMsg(n ? `Matched ${n}` : "Nothing new to match"); })}>
        Match now
      </button>
    </span>
  );
}

export function TxActions({ client, id, status, description, amount, posted }: { client: string; id: number; status: string; description: string; amount: string; posted: string }) {
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState(false);
  const [msg, setMsg] = useState(`Hi, can you upload the receipt for ${description.replace(/^CARD \d+ /, "")} on ${posted} (${amount})? We need it to book the expense.`);
  if (status === "matched") return null;
  if (asking)
    return (
      <div style={{ display: "grid", gap: 6, minWidth: 260 }}>
        <textarea aria-label="Message to the client" value={msg} onChange={(e) => setMsg(e.target.value)} rows={3} style={{ border: "1px solid var(--line-2)", borderRadius: 6, padding: 8, fontSize: 12.5 }} />
        <span style={{ display: "flex", gap: 6 }}>
          <button className="btn sm primary" disabled={pending} onClick={() => start(async () => (await requestReceipt(client, id, msg), setAsking(false)))}>Send request</button>
          <button className="btn sm ghost" onClick={() => setAsking(false)}>Cancel</button>
        </span>
      </div>
    );
  return (
    <span style={{ display: "inline-flex", gap: 6 }}>
      {status === "unmatched" && <button className="btn sm" onClick={() => setAsking(true)}>Ask client</button>}
      {status !== "ignored" ? (
        <button className="btn sm ghost" disabled={pending} onClick={() => start(() => setTransaction(client, id, "ignored"))}>No receipt needed</button>
      ) : (
        <button className="btn sm ghost" disabled={pending} onClick={() => start(() => setTransaction(client, id, "unmatched"))}>Undo</button>
      )}
    </span>
  );
}
