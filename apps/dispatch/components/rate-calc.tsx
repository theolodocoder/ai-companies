"use client";

import { useMemo, useState } from "react";
import { ACCESSORIALS, CITIES, price, type Accessorial } from "@/lib/rates";

const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

/** The same rate table the agent uses, for quick quotes on the phone. */
export function RateCalc() {
  const cities = Object.keys(CITIES);
  const [f, setF] = useState({ origin: "Dallas, TX", destination: "Denver, CO", mode: "FTL" as "FTL" | "LTL" | "Reefer", pallets: 12, weight: 14000, acc: [] as Accessorial[] });
  const q = useMemo(() => {
    try {
      return { ok: price(f.origin, f.destination, f.mode, f.pallets, f.weight, f.acc) };
    } catch (e) {
      return { err: (e as Error).message };
    }
  }, [f]);
  const set = (k: string, v: unknown) => setF((x) => ({ ...x, [k]: v }));
  return (
    <div className="form">
      <div className="grid2" style={{ gap: 10 }}>
        <label className="field"><span>From</span><select value={f.origin} onChange={(e) => set("origin", e.target.value)}>{cities.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="field"><span>To</span><select value={f.destination} onChange={(e) => set("destination", e.target.value)}>{cities.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="field"><span>Mode</span><select value={f.mode} onChange={(e) => set("mode", e.target.value)}><option>FTL</option><option>LTL</option><option>Reefer</option></select></label>
        <label className="field"><span>Pallets</span><input type="number" min={1} max={26} value={f.pallets} onChange={(e) => set("pallets", Number(e.target.value))} /></label>
        <label className="field"><span>Weight, lb</span><input type="number" min={100} max={44000} value={f.weight} onChange={(e) => set("weight", Number(e.target.value))} /></label>
      </div>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
        {(Object.keys(ACCESSORIALS) as Accessorial[]).map((a) => (
          <label key={a} className="check small">
            <input type="checkbox" checked={f.acc.includes(a)} onChange={(e) => set("acc", e.target.checked ? [...f.acc, a] : f.acc.filter((x) => x !== a))} />
            {a.replace("_", " ")} (+{usd(ACCESSORIALS[a])})
          </label>
        ))}
      </div>
      {"ok" in q && q.ok ? (
        <div className="notice ok" style={{ display: "grid", gap: 2 }}>
          <b style={{ fontSize: 18 }}>{usd(q.ok.total)}</b>
          <span className="small">
            {q.ok.miles} mi, {q.ok.mode}: {usd(q.ok.linehaul)} linehaul + {usd(q.ok.fuel)} fuel{q.ok.extras ? ` + ${usd(q.ok.extras)} extras` : ""}
            {q.ok.mode !== f.mode ? ". Priced as a full truck because LTL tops out at 10 pallets." : ""}
          </span>
        </div>
      ) : (
        <p className="notice">{"err" in q ? q.err : ""}</p>
      )}
    </div>
  );
}
