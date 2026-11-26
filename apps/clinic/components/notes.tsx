"use client";

import { useState, useTransition } from "react";
import { savePatientNotes } from "@/lib/actions";

export function Notes({ id, notes }: { id: string; notes: string }) {
  const [v, setV] = useState(notes);
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState(false);
  return (
    <div className="form">
      <textarea aria-label="Patient notes" rows={4} value={v} onChange={(e) => (setV(e.target.value), setSaved(false))} maxLength={1000} style={{ border: "1px solid var(--line-2)", borderRadius: 6, padding: 10, lineHeight: 1.5 }} placeholder="Front desk notes, preferences" />
      <div className="row-actions">
        <button className="btn sm primary" disabled={pending || v === notes} onClick={() => start(async () => (await savePatientNotes(id, v), setSaved(true)))}>Save notes</button>
        {saved && <span className="muted small">Saved</span>}
      </div>
    </div>
  );
}
