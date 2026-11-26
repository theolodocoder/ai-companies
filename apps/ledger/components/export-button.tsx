"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function ExportButton({ client, ready }: { client: string; ready: number }) {
  const [format, setFormat] = useState<"qbo" | "csv">("qbo");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();
  return (
    <div className="form">
      <label className="field">
        <span>Format</span>
        <select value={format} onChange={(e) => setFormat(e.target.value as "qbo" | "csv")}>
          <option value="qbo">QuickBooks Online bills CSV (one row per line, with accounts)</option>
          <option value="csv">Plain CSV (one row per document)</option>
        </select>
      </label>
      {msg && <p className="notice small">{msg}</p>}
      <div>
        <button
          className="btn primary"
          disabled={busy || !ready}
          onClick={async () => {
            setBusy(true);
            setMsg(null);
            const res = await fetch("/api/export", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client, format }) });
            const j = await res.json().catch(() => ({}));
            setBusy(false);
            if (!res.ok) return setMsg(j.error ?? "Export failed.");
            window.location.href = j.url;
            router.refresh();
          }}
        >
          {busy ? "Exporting" : ready ? `Export ${ready} document${ready > 1 ? "s" : ""}` : "Nothing ready to export"}
        </button>
      </div>
    </div>
  );
}
