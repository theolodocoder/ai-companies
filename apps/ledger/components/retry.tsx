"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function RetryButton({ id, label = "Read again" }: { id: number; label?: string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();
  return (
    <span style={{ display: "inline-grid", gap: 4 }}>
      <button
        className="btn sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const fd = new FormData();
          fd.append("retry", String(id));
          const res = await fetch("/api/extract", { method: "POST", body: fd }).catch(() => null);
          const j = await res?.json().catch(() => ({}));
          setMsg(res?.status === 429 ? "Busy, try again in a minute." : res?.ok ? null : (j?.error ?? "Couldn't read it."));
          setBusy(false);
          router.refresh();
        }}
      >
        {busy ? "Reading" : label}
      </button>
      {msg && <small style={{ color: "var(--red)" }}>{msg}</small>}
    </span>
  );
}
