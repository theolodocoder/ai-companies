"use client";

import { useTransition } from "react";
import { setClaimStatus, setQuoteStatus } from "@/lib/actions";

export function StatusSelect({ kind, number, value, options }: { kind: "claim" | "quote"; number: number; value: string; options: [string, string][] }) {
  const [pending, start] = useTransition();
  return (
    <select
      aria-label={`${kind} ${number} status`}
      value={value}
      disabled={pending}
      onChange={(e) => start(() => (kind === "claim" ? setClaimStatus(number, e.target.value as never) : setQuoteStatus(number, e.target.value as never)))}
      style={{ border: "1px solid var(--line-2)", borderRadius: 6, padding: "4px 6px", background: "var(--surface)" }}
    >
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
}
