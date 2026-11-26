import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { QuoteRequestForm } from "@/components/portal-forms";
import { PORTAL_CUSTOMER, ws } from "@/lib/session";
import { QUOTE, usd, dayYear } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function PortalQuotes() {
  const w = await ws();
  const rows = await sql`select * from kestrel.quotes where ws = ${w} and (customer_id = ${PORTAL_CUSTOMER.id} or lower(contact_email) = ${PORTAL_CUSTOMER.email}) order by created_at desc`;
  return (
    <Shell title="Quotes">
      <div className="grid2" style={{ gridTemplateColumns: "minmax(0, 1.3fr) minmax(0, 1fr)", alignItems: "start" }}>
        <div className="card table-card">
          <table className="t">
            <thead><tr><th>Quote</th><th>Lane</th><th>Freight</th><th className="r">Total</th><th>Status</th></tr></thead>
            <tbody>
              {rows.map((q) => (
                <tr key={q.number}>
                  <td><b>{q.number}</b><small>{dayYear(q.created_at)}, valid 7 days</small></td>
                  <td>{q.origin} to {q.destination}<small>{q.miles} mi</small></td>
                  <td>{q.mode}, {q.pallets} pallets</td>
                  <td className="r"><b>{usd(q.total)}</b></td>
                  <td><span className={`pill ${QUOTE[q.status][1]}`}>{QUOTE[q.status][0]}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <p className="empty">No quotes yet. Request one and it usually comes back within the hour.</p>}
        </div>
        <div className="card card-b" style={{ paddingTop: 16 }}>
          <b style={{ display: "block", marginBottom: 12 }}>Request a quote</b>
          <QuoteRequestForm />
        </div>
      </div>
    </Shell>
  );
}
