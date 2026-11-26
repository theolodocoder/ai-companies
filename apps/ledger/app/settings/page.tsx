import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { SettingsForm } from "@/components/settings-form";
import { ws } from "@/lib/session";
import { ACCOUNT, CATEGORIES } from "@/lib/schema";

export const dynamic = "force-dynamic";

const CHECKS = [
  ["Schema", "Every field has the right type and format, or the document is rejected before it reaches the books."],
  ["Line math", "Quantity times unit price equals each line amount."],
  ["Subtotal", "Line items add up to the subtotal printed on the bill."],
  ["Total", "Subtotal plus tax plus tip equals the total."],
  ["Dates", "Real dates, not in the future, and the due date isn't before the bill date."],
  ["Required fields", "Vendor, date, total, currency, category, and an invoice number on invoices."],
  ["Duplicates", "Same vendor and invoice number, or same vendor, date and total, as a bill already booked."],
  ["Confidence", "Any field the AI was unsure about goes to a person."],
];

export default async function Settings() {
  const [s] = await sql`select * from tallyhouse.workspaces where id = ${await ws()}`;
  return (
    <Shell title="Review settings">
      <div className="grid2" style={{ alignItems: "start" }}>
        <div className="stack">
          <div className="card card-b" style={{ paddingTop: 16 }}>
            <b style={{ display: "block", marginBottom: 12 }}>When a person needs to look</b>
            <SettingsForm minConfidence={Number(s.min_confidence)} autoApprove={s.auto_approve} />
          </div>
          <div className="card table-card">
            <div className="card-h"><h2>Checks on every document</h2></div>
            <table className="t"><tbody>{CHECKS.map(([k, v]) => <tr key={k}><td className="nowrap"><b style={{ fontWeight: 600 }}>{k}</b></td><td>{v}</td></tr>)}</tbody></table>
          </div>
        </div>
        <div className="card table-card">
          <div className="card-h"><h2>Chart of accounts</h2></div>
          <table className="t">
            <thead><tr><th>Account</th><th>Category</th></tr></thead>
            <tbody>{CATEGORIES.map((c) => <tr key={c}><td>{ACCOUNT[c]}</td><td>{c}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
    </Shell>
  );
}
