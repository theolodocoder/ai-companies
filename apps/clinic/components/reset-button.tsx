"use client";

import { useState, useTransition } from "react";
import { resetWorkspace } from "@/lib/actions";

export function ResetButton() {
  const [sure, setSure] = useState(false);
  const [pending, start] = useTransition();
  return sure ? (
    <div className="reset-confirm">
      <span>Put all sample data back to the start?</span>
      <button className="btn sm" disabled={pending} onClick={() => start(async () => (await resetWorkspace(), setSure(false)))}>
        {pending ? "Resetting" : "Reset"}
      </button>
      <button className="btn sm ghost" onClick={() => setSure(false)}>
        Cancel
      </button>
    </div>
  ) : (
    <button className="reset" onClick={() => setSure(true)}>
      Reset sample data
    </button>
  );
}
