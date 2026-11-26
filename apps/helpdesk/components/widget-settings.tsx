"use client";

import { useActionState, useState } from "react";
import { saveWidget } from "@/lib/knowledge-actions";

export function WidgetSettings({ name, greeting }: { name: string; greeting: string }) {
  const [state, action, pending] = useActionState(saveWidget, null);
  return (
    <form action={action} className="form">
      <label className="field">
        <span>Assistant name</span>
        <input name="assistant_name" defaultValue={name} maxLength={40} required />
      </label>
      <label className="field">
        <span>Greeting</span>
        <textarea name="widget_greeting" defaultValue={greeting} maxLength={200} rows={2} required />
      </label>
      {state && "error" in state && <p className="notice bad">{state.error}</p>}
      {state && "ok" in state && <p className="notice ok">{state.ok}</p>}
      <div>
        <button className="btn primary" disabled={pending}>
          Save
        </button>
      </div>
    </form>
  );
}

export function CopyCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <pre className="code">{code}</pre>
      <div>
        <button
          className="btn sm"
          onClick={async () => {
            await navigator.clipboard.writeText(code).catch(() => {});
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? "Copied" : "Copy code"}
        </button>
      </div>
    </div>
  );
}
