"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Upload, Loader2 } from "lucide-react";

/** Drop or pick files. Each one is stored, read by AI and checked; the list refreshes as they finish. */
export function Uploader({ client, label = "Drop bills and receipts here" }: { client?: string; label?: string }) {
  const [over, setOver] = useState(false);
  const [working, setWorking] = useState<string[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();

  async function send(files: FileList | File[]) {
    setNotes([]);
    for (const f of Array.from(files)) {
      setWorking((w) => [...w, f.name]);
      const fd = new FormData();
      fd.append("file", f);
      if (client) fd.append("client", client);
      try {
        const res = await fetch("/api/extract", { method: "POST", body: fd });
        const j = await res.json().catch(() => ({}));
        if (res.status === 429) setNotes((n) => [...n, `${f.name}: saved, but the reader is busy. Retry it from the list in a minute.`]);
        else if (!res.ok) setNotes((n) => [...n, `${f.name}: ${j.error ?? "something went wrong"}`]);
      } catch {
        setNotes((n) => [...n, `${f.name}: couldn't upload. Check your connection.`]);
      }
      setWorking((w) => w.filter((x) => x !== f.name));
      router.refresh();
    }
  }

  return (
    <div className="stack" style={{ gap: 8 }}>
      <div
        className={`drop ${over ? "over" : ""}`}
        onDragOver={(e) => (e.preventDefault(), setOver(true))}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => (e.preventDefault(), setOver(false), send(e.dataTransfer.files))}
      >
        <Upload size={20} className="muted" aria-hidden />
        <span style={{ flex: 1 }}>
          <b style={{ display: "block" }}>{label}</b>
          <span className="muted small">PDF, PNG, JPG or WebP up to 4 MB. Each one is read, checked and filed in a few seconds.</span>
        </span>
        <button className="btn primary" onClick={() => input.current?.click()}>
          Choose files
        </button>
        <input ref={input} type="file" multiple hidden accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => (send(e.target.files ?? []), (e.target.value = ""))} />
      </div>
      {working.length > 0 && (
        <p className="reading" aria-live="polite">
          <Loader2 size={15} className="spin" aria-hidden /> Reading {working.length === 1 ? working[0] : `${working.length} files`}
        </p>
      )}
      {notes.map((n) => (
        <p key={n} className="notice small" style={{ margin: 0 }}>
          {n}
        </p>
      ))}
    </div>
  );
}
