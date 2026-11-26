import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { PORTAL_CLIENT, ws } from "@/lib/session";
import { money, date } from "@/lib/format";

export const dynamic = "force-dynamic";
const STATUS: Record<string, [string, string]> = { queued: ["Received", "p-grey"], processing: ["Received", "p-grey"], failed: ["Received", "p-grey"], needs_review: ["Being checked", "p-amber"], approved: ["Booked", "p-green"], exported: ["Booked", "p-green"] };

export default async function PortalDocs() {
  const rows = await sql`select id, filename, status, data, uploaded_at from tallyhouse.documents where ws = ${await ws()} and client_id = ${PORTAL_CLIENT} order by coalesce(data->>'invoice_date', to_char(uploaded_at, 'YYYY-MM-DD')) desc`;
  return (
    <Shell title="Documents">
      <div className="card table-card">
        <table className="t">
          <thead><tr><th>Vendor</th><th>Date</th><th>Category</th><th className="r">Total</th><th>Status</th><th /></tr></thead>
          <tbody>
            {rows.map((d) => (
              <tr key={d.id}>
                <td>{d.data?.vendor_name ?? d.filename}<small>{d.data?.invoice_number ?? ""}</small></td>
                <td className="nowrap">{date(d.data?.invoice_date ?? d.uploaded_at)}</td>
                <td>{d.data?.category}</td>
                <td className="r">{money(d.data?.total, d.data?.currency)}</td>
                <td><span className={`pill ${STATUS[d.status][1]}`}>{STATUS[d.status][0]}</span></td>
                <td className="r"><a className="btn sm ghost" href={`/api/doc/${d.id}`} target="_blank" rel="noreferrer">View</a></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Shell>
  );
}
