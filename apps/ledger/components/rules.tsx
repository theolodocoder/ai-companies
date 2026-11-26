"use client";

import { useState, useTransition } from "react";
import { CATEGORIES } from "@/lib/schema";
import { deleteRule, saveRule } from "@/lib/review";

export function RuleRow({ client, vendor, ruleKey, category, auto }: { client: string; vendor: string; ruleKey: string | null; category: string | null; auto: boolean }) {
  const [cat, setCat] = useState(category ?? "");
  const [a, setA] = useState(auto);
  const [pending, start] = useTransition();
  const dirty = cat !== (category ?? "") || a !== auto;
  return (
    <span style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <select aria-label={`Category for ${vendor}`} value={cat} onChange={(e) => setCat(e.target.value)} style={{ border: "1px solid var(--line-2)", borderRadius: 6, padding: "4px 6px" }}>
        <option value="">No rule</option>
        {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
      </select>
      <label className="check small"><input type="checkbox" checked={a} disabled={!cat} onChange={(e) => setA(e.target.checked)} /> Approve when clean</label>
      {dirty && cat && <button className="btn sm primary" disabled={pending} onClick={() => start(() => saveRule({ client, vendor, category: cat, auto: a }))}>Save</button>}
      {ruleKey && !cat && <button className="btn sm danger" disabled={pending} onClick={() => start(() => deleteRule(client, ruleKey))}>Remove rule</button>}
    </span>
  );
}
