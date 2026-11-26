"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cancelVisit, visitStatus } from "@/lib/actions";

export function VisitActions({ id, status, rescheduleHref }: { id: number; status: string; rescheduleHref: string }) {
  const [pending, start] = useTransition();
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("Patient called to cancel");
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();
  if (status === "cancelled") return msg ? <p className="notice ok small">{msg}</p> : null;
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div className="row-actions">
        {status === "booked" && <button className="btn sm primary" disabled={pending} onClick={() => start(() => visitStatus(id, "arrived"))}>Check in</button>}
        {status === "arrived" && <button className="btn sm primary" disabled={pending} onClick={() => start(() => visitStatus(id, "completed"))}>Complete visit</button>}
        {status === "booked" && <button className="btn sm" disabled={pending} onClick={() => start(() => visitStatus(id, "no_show"))}>No-show</button>}
        {["completed", "no_show", "arrived"].includes(status) && <button className="btn sm ghost" disabled={pending} onClick={() => start(() => visitStatus(id, "booked"))}>Undo</button>}
        {status === "booked" && <button className="btn sm" onClick={() => router.push(rescheduleHref)}>Reschedule</button>}
        {status === "booked" && <button className="btn sm danger" onClick={() => setCancelling(true)}>Cancel</button>}
      </div>
      {cancelling && (
        <div style={{ display: "grid", gap: 6 }}>
          <input aria-label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} style={{ border: "1px solid var(--line-2)", borderRadius: 6, padding: "6px 8px" }} />
          <span className="row-actions">
            <button className="btn sm danger" disabled={pending} onClick={() => start(async () => { const r = await cancelVisit(id, reason); setMsg("ok" in r ? r.ok : r.error); setCancelling(false); })}>Cancel appointment</button>
            <button className="btn sm ghost" onClick={() => setCancelling(false)}>Keep it</button>
          </span>
        </div>
      )}
      {msg && <p className="notice small">{msg}</p>}
    </div>
  );
}

/** Keeps the schedule current while it's on screen, so bookings from assistants and the website appear. */
export function LiveRefresh({ seconds = 12 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => !document.hidden && router.refresh(), seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}
