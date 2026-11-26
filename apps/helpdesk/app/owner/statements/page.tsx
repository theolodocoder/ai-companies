import { Download } from "lucide-react";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { ws } from "@/lib/session";
import { usd } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Statements() {
  const rows = await sql`select s.*, s.rent_collected::float as rc, s.management_fee::float as fee, s.repairs::float as rep, s.payout::float as pay, pr.name
    from larkspur.owner_statements s join larkspur.properties pr on pr.ws = s.ws and pr.id = s.property_id
    where s.ws = ${await ws()} order by s.month desc, pr.name`;
  const month = (d: Date) => new Date(d).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <Shell
      title="Statements"
      actions={
        <a className="btn" href="/api/statements" download>
          <Download size={15} aria-hidden /> Download CSV
        </a>
      }
    >
      <p className="muted" style={{ margin: "0 0 16px" }}>
        Management fee is 8% of rent collected, with no fee in months when no rent is collected. Repairs up to $750 are handled without asking you.
      </p>
      <div className="card table-card">
        <table className="t">
          <thead>
            <tr>
              <th>Month</th>
              <th>Property</th>
              <th className="r">Rent collected</th>
              <th className="r">Management fee</th>
              <th className="r">Repairs</th>
              <th className="r">Payout</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td className="nowrap">{month(r.month)}</td>
                <td>{r.name}</td>
                <td className="r">{usd(r.rc)}</td>
                <td className="r">{usd(-r.fee)}</td>
                <td className="r">{r.rep ? usd(-r.rep) : ""}</td>
                <td className="r">
                  <b>{usd(r.pay)}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Shell>
  );
}
