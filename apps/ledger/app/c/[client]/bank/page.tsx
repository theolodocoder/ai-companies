import Link from "next/link";
import { notFound } from "next/navigation";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { MatchNow, TxActions } from "@/components/bank-actions";
import { ws } from "@/lib/session";
import { TX, money, date } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Bank({ params, searchParams }: { params: Promise<{ client: string }>; searchParams: Promise<{ show?: string }> }) {
  const { client } = await params;
  const show = (await searchParams).show ?? "missing";
  const w = await ws();
  const [c] = await sql`select name from tallyhouse.clients where ws = ${w} and id = ${client}`;
  if (!c) notFound();
  const rows = await sql`select t.*, d.data->>'vendor_name' as vendor, r.created_at as asked_at
    from tallyhouse.transactions t left join tallyhouse.documents d on d.ws = t.ws and d.id = t.document_id
    left join lateral (select created_at from tallyhouse.receipt_requests r where r.ws = t.ws and r.transaction_id = t.id order by id desc limit 1) r on true
    where t.ws = ${w} and t.client_id = ${client} and (${show} = 'all' or t.status in ('unmatched', 'requested'))
    order by t.posted desc, t.id desc`;
  const [s] = await sql`select count(*)::int as total, count(*) filter (where status = 'matched')::int as matched, count(*) filter (where status in ('unmatched','requested'))::int as missing,
      coalesce(sum(amount) filter (where status in ('unmatched','requested')), 0)::float as missing_amt from tallyhouse.transactions where ws = ${w} and client_id = ${client}`;
  return (
    <Shell title={`${c.name}: bank feed`} client={client} actions={<MatchNow client={client} />}>
      <div className="stack">
        <div className="grid3">
          <div className="card stat"><small>Matched to a document</small><b>{s.total ? `${Math.round((100 * s.matched) / s.total)}%` : "None"}</b><span>{s.matched} of {s.total} transactions</span></div>
          <div className="card stat"><small>Missing receipts</small><b>{s.missing}</b><span>{money(s.missing_amt)} not backed by a document</span></div>
          <div className="card stat"><small>How matching works</small><b style={{ fontSize: 15, marginTop: 4 }}>Same amount, close date</b><span>Exact to the cent, 3 days before to 14 days after the bill date</span></div>
        </div>
        <div className="seg" style={{ alignSelf: "start" }}>
          <Link href={`/c/${client}/bank?show=missing`} className={show !== "all" ? "on" : undefined}>Missing receipts</Link>
          <Link href={`/c/${client}/bank?show=all`} className={show === "all" ? "on" : undefined}>All transactions</Link>
        </div>
        <div className="card table-card">
          <table className="t">
            <thead><tr><th>Date</th><th>Description</th><th>Account</th><th className="r">Amount</th><th>Status</th><th /></tr></thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id}>
                  <td className="nowrap">{date(t.posted)}</td>
                  <td>{t.description}{t.document_id && <small><Link href={`/c/${client}/documents/${t.document_id}`}>{t.vendor ?? `Document ${t.document_id}`}</Link></small>}</td>
                  <td className="nowrap">{t.account}</td>
                  <td className="r nowrap"><b>{money(t.amount)}</b></td>
                  <td><span className={`pill ${TX[t.status][1]}`}>{TX[t.status][0]}</span>{t.status === "requested" && t.asked_at && <small>Asked {date(t.asked_at)}</small>}</td>
                  <td className="r"><TxActions client={client} id={t.id} status={t.status} description={t.description} amount={money(t.amount)} posted={date(t.posted)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <p className="empty">Every transaction is matched to a document.</p>}
        </div>
      </div>
    </Shell>
  );
}
