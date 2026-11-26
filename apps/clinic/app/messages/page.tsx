import Link from "next/link";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { ws } from "@/lib/session";
import { when } from "@/lib/format";

export const dynamic = "force-dynamic";
const KIND: Record<string, string> = { reminder: "Reminder", confirmation: "Confirmation", cancellation: "Cancellation", waitlist_offer: "Waitlist offer" };

export default async function Messages({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const show = (await searchParams).show ?? "all";
  const rows = await sql`select m.*, p.name from fernhill.messages m join fernhill.patients p on p.ws = m.ws and p.id = m.patient_id
    where m.ws = ${await ws()} and (${show} = 'all' or m.status = ${show}) order by case when m.status = 'scheduled' then 0 else 1 end, m.send_at desc limit 200`;
  return (
    <Shell title="Messages">
      <div className="page-head">
        <div className="seg">
          {[["all", "All"], ["scheduled", "Scheduled"], ["sent", "Sent"], ["cancelled", "Cancelled"]].map(([k, l]) => <Link key={k} href={`/messages?show=${k}`} className={k === show ? "on" : undefined}>{l}</Link>)}
        </div>
        <p className="muted small" style={{ margin: "0 0 0 8px" }}>Confirmations, reminders and waitlist offers go out automatically. In this sandbox they are logged here and never actually sent.</p>
      </div>
      <div className="card table-card">
        <table className="t">
          <thead><tr><th>Send at</th><th>To</th><th>Type</th><th>Message</th><th>Status</th></tr></thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.id}>
                <td className="nowrap small">{when(m.send_at)}</td>
                <td className="nowrap"><Link href={`/patients/${m.patient_id}`}>{m.name}</Link><small>{m.channel === "sms" ? "Text" : "Email"}</small></td>
                <td className="nowrap">{KIND[m.kind]}</td>
                <td className="small" style={{ maxWidth: 520 }}>{m.body}</td>
                <td><span className={`pill ${m.status === "sent" ? "p-green" : m.status === "scheduled" ? "p-blue" : "p-grey"}`}>{m.status[0].toUpperCase() + m.status.slice(1)}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="empty">No messages.</p>}
      </div>
    </Shell>
  );
}
