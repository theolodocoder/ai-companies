import Link from "next/link";
import { notFound } from "next/navigation";
import { Mail, Upload, User, Archive } from "lucide-react";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { Uploader } from "@/components/uploader";
import { RetryButton } from "@/components/retry";
import { ws } from "@/lib/session";
import { DOC, money, date, initials } from "@/lib/format";

export const dynamic = "force-dynamic";
const TABS = { review: "To review", ready: "Ready to export", exported: "Exported", all: "All" } as const;
type Tab = keyof typeof TABS;
const SRC = { email: Mail, upload: Upload, portal: User, history: Archive };

export default async function Documents({ params, searchParams }: { params: Promise<{ client: string }>; searchParams: Promise<{ tab?: Tab }> }) {
  const { client } = await params;
  const w = await ws();
  const [c] = await sql`select * from tallyhouse.clients where ws = ${w} and id = ${client}`;
  if (!c) notFound();
  const counts = Object.fromEntries((await sql`select status, count(*)::int as n from tallyhouse.documents where ws = ${w} and client_id = ${client} group by 1`).map((r) => [r.status, r.n]));
  const review = (counts.needs_review ?? 0) + (counts.failed ?? 0) + (counts.queued ?? 0) + (counts.processing ?? 0);
  const tab: Tab = (await searchParams).tab ?? (review ? "review" : "all");
  const rows = await sql`select d.*, (select t.description from tallyhouse.transactions t where t.ws = d.ws and t.document_id = d.id limit 1) as paid_by
    from tallyhouse.documents d where d.ws = ${w} and d.client_id = ${client}
      and (${tab} = 'all' or (${tab} = 'review' and d.status in ('needs_review','failed','queued','processing')) or (${tab} = 'ready' and d.status = 'approved') or (${tab} = 'exported' and d.status = 'exported'))
    order by d.uploaded_at desc, d.id desc`;
  const n: Record<Tab, number> = { review, ready: counts.approved ?? 0, exported: counts.exported ?? 0, all: Object.values(counts).reduce((a: number, b) => a + Number(b), 0) as number };
  return (
    <Shell title={c.name} client={client}>
      <div className="stack">
        <Uploader client={client} />
        <div className="page-head" style={{ marginBottom: 0 }}>
          <div className="seg">
            {(Object.keys(TABS) as Tab[]).map((k) => (
              <Link key={k} href={`/c/${client}/documents?tab=${k}`} className={k === tab ? "on" : undefined}>
                {TABS[k]} {n[k] ? <span className="muted">{n[k]}</span> : null}
              </Link>
            ))}
          </div>
        </div>
        <div className="card table-card">
          <table className="t">
            <thead><tr><th>Vendor</th><th>Number</th><th>Date</th><th>Category</th><th className="r">Total</th><th>Status</th><th>Paid</th></tr></thead>
            <tbody>
              {rows.map((d) => {
                const x = d.data ?? {};
                const Src = SRC[d.source as keyof typeof SRC];
                return (
                  <tr key={d.id}>
                    <td>
                      <Link href={`/c/${client}/documents/${d.id}`} className="vcell" style={{ textDecoration: "none", color: "inherit" }}>
                        <span className="vlogo">{initials(x.vendor_name ?? d.filename)}</span>
                        <span>
                          <b style={{ fontWeight: 600 }}>{x.vendor_name ?? d.filename}</b>
                          <small style={{ display: "flex", gap: 4, alignItems: "center" }}>
                            <Src size={12} aria-hidden /> {d.source === "history" ? "Booked" : d.source === "portal" ? `From ${d.uploaded_by}` : d.source === "email" ? "Emailed in" : "Uploaded"}, {date(d.uploaded_at)}
                          </small>
                        </span>
                      </Link>
                    </td>
                    <td className="nowrap">{x.invoice_number ?? (x.document_type === "receipt" ? <span className="muted">Receipt</span> : "")}</td>
                    <td className="nowrap">{date(x.invoice_date)}</td>
                    <td>{x.category}</td>
                    <td className="r nowrap"><b>{money(x.total, x.currency)}</b></td>
                    <td>
                      <span className={`pill ${DOC[d.status][1]}`}>{DOC[d.status][0]}</span>
                      {d.status === "needs_review" && <small>{d.duplicate_of ? "Possible duplicate" : `${d.issues.length} to check`}</small>}
                      {d.status === "failed" && <div style={{ marginTop: 4 }}><RetryButton id={d.id} /></div>}
                      {d.status === "queued" && <div style={{ marginTop: 4 }}><RetryButton id={d.id} label="Read now" /></div>}
                    </td>
                    <td className="small">{d.paid_by ? <span title={d.paid_by}>Matched</span> : <span className="muted">Not yet</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!rows.length && <p className="empty">Nothing here.</p>}
        </div>
      </div>
    </Shell>
  );
}
