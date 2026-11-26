"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";

export function UploadDoc() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const router = useRouter();
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/knowledge", { method: "POST", body: new FormData(e.currentTarget) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setBusy(false);
    if (res?.ok) {
      setMsg({ ok: true, text: `Added ${j.sections} sections. The assistant can cite them now.` });
      form.current?.reset();
      router.refresh();
    } else setMsg({ ok: false, text: j?.error ?? "Upload failed. Try again." });
  }
  return (
    <form ref={form} onSubmit={submit} className="form">
      <label className="field">
        <span>File</span>
        <input type="file" name="file" accept=".pdf,.md,.markdown,.txt,application/pdf,text/plain,text/markdown" required />
        <small>PDF, Markdown or plain text, up to 3 MB. Headings become citable sections.</small>
      </label>
      <label className="field">
        <span>Title</span>
        <input name="title" maxLength={100} placeholder="For example, Holiday trash schedule" />
      </label>
      <label className="field">
        <span>Who can see it</span>
        <select name="audience" defaultValue="tenant">
          <option value="tenant">Residents</option>
          <option value="owner">Owners</option>
          <option value="all">Everyone</option>
        </select>
      </label>
      {msg && <p className={`notice ${msg.ok ? "ok" : "bad"}`}>{msg.text}</p>}
      <div>
        <button className="btn primary" disabled={busy}>
          <Upload size={15} aria-hidden /> {busy ? "Reading and indexing" : "Upload and index"}
        </button>
      </div>
    </form>
  );
}
