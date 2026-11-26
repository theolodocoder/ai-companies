"use client";

import { useActionState, useState, useTransition } from "react";
import { payRent, setAutopay } from "@/lib/resident-actions";

export function PayForm({ balance }: { balance: number }) {
  const [state, action, pending] = useActionState(payRent, null);
  const [method, setMethod] = useState<"bank" | "card">("bank");
  const [amount, setAmount] = useState(balance > 0 ? balance.toFixed(2) : "");
  const fee = method === "card" ? Math.round(Number(amount || 0) * 2.9) / 100 : 0;
  return (
    <form action={action} className="form" id="pay">
      <label className="field">
        <span>Amount</span>
        <input name="amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required />
      </label>
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <span>Pay with</span>
        <label className="check">
          <input type="radio" name="method" value="bank" checked={method === "bank"} onChange={() => setMethod("bank")} />
          Bank account, Chase ending 6620 (no fee)
        </label>
        <label className="check">
          <input type="radio" name="method" value="card" checked={method === "card"} onChange={() => setMethod("card")} />
          Visa ending 4417 (2.9% card fee{fee ? `, ${fee.toLocaleString("en-US", { style: "currency", currency: "USD" })}` : ""})
        </label>
      </fieldset>
      {state && "error" in state && <p className="notice bad">{state.error}</p>}
      {state && "ok" in state && <p className="notice ok">{state.ok}</p>}
      <div>
        <button className="btn primary" disabled={pending || !Number(amount)}>
          {pending ? "Paying" : `Pay ${(Number(amount || 0) + fee).toLocaleString("en-US", { style: "currency", currency: "USD" })}`}
        </button>
      </div>
    </form>
  );
}

export function AutopayToggle({ on }: { on: boolean }) {
  const [pending, start] = useTransition();
  return (
    <div id="autopay" style={{ display: "flex", gap: 12, alignItems: "center" }}>
      <span style={{ flex: 1 }}>
        <b style={{ display: "block" }}>Autopay {on ? "is on" : "is off"}</b>
        <span className="muted small">{on ? "We take rent and fees from Chase ending 6620 on the 1st." : "Pay automatically on the 1st from Chase ending 6620. No fee."}</span>
      </span>
      <button className={on ? "btn" : "btn primary"} disabled={pending} onClick={() => start(() => setAutopay(!on))}>
        {on ? "Turn off" : "Turn on"}
      </button>
    </div>
  );
}
