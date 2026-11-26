import Link from "next/link";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { Uploader } from "@/components/uploader";
import { PORTAL_CLIENT, ws } from "@/lib/session";
import { money, date } from "@/lib/format";

export const dynamic = "force-dynamic";
const STATUS: Record<string, [string, string]> = { queued: ["Received", "p-grey"], processing: ["Received", "p-grey"], failed: ["Received", "p-grey"], needs_review: ["Being checked", "p-amber"], approved: ["Booked", "p-green"], exported: ["Booked", "p-green"] };

export default async function PortalHome() {
  const w = await ws();
  const [requests, recent, [m]] = await Promise.all([
    sql`select r.*, t.description, t.amount, t.posted from tallyhouse.receipt_requests r join tallyhouse.transactions t on t.ws = r.ws and t.id = r.transaction_id
      where r.ws = ${w} and r.client_id = ${PORTAL_CLIENT} and r.status = 'open' order by r.created_at desc`,
    sql`select id, filename, status, data, uploaded_at from tallyhouse.documents where ws = ${w} and client_id = ${PORTAL_CLIENT} and source <> 'history' order by uploaded_at desc limit 6`,
    sql`select coalesce(sum((data->>'total')::numeric), 0)::float as spend, count(*)::int as n from tallyhouse.documents where ws = ${w} and client_id = ${PORTAL_CLIENT}
      and status in ('approved','exported') and coalesce(data->>'currency','USD') = 'USD' and (data->>'invoice_date') >= to_char(date_trunc('month', now()), 'YYYY-MM-DD')`,
  ]);
  return (
    <Shell title="Home">
      <div className="stack" style={{ maxWidth: 980 }}>
        <div className="page-head" style={{ marginBottom: 0 }}>
          <div>
            <h2>Hello, Dr. Patel</h2>
            <p>{requests.length ? `Sam needs ${requests.length} receipt${requests.length > 1 ? "s" : ""} from you to close the month.` : "Nothing needed from you right now."} {money(m.spend)} booked so far this month.</p>
          </div>
        </div>
        {requests.length > 0 && (
          <div className="card table-card">
            <div className="card-h"><h2>Receipts we need</h2></div>
            <table className="t">
              <tbody>
                {requests.map((r) => (
                  <tr key={r.id}>
                    <td className="nowrap"><b>{money(r.amount)}</b><small>{date(r.posted)}</small></td>
                    <td>{r.description.replace(/^CARD \d+ /, "")}<small>{r.message}</small></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="muted small" style={{ margin: "0 18px 14px" }}>Upload the receipt below. We match it to the card charge automatically.</p>
          </div>
        )}
        <Uploader label="Send us bills and receipts" />
        <div className="card table-card">
          <div className="card-h"><h2>Recently sent</h2><div className="right"><Link className="btn sm ghost" href="/portal/documents">All documents</Link></div></div>
          <table className="t">
            <tbody>
              {recent.map((d) => (
                <tr key={d.id}>
                  <td>{d.data?.vendor_name ?? d.filename}<small>Sent {date(d.uploaded_at)}</small></td>
                  <td className="r">{money(d.data?.total, d.data?.currency)}</td>
                  <td className="r"><span className={`pill ${STATUS[d.status][1]}`}>{STATUS[d.status][0]}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!recent.length && <p className="empty">Nothing sent yet.</p>}
        </div>
      </div>
    </Shell>
  );
}
