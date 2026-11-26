import { notFound } from "next/navigation";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { RuleRow } from "@/components/rules";
import { ws } from "@/lib/session";
import { money, date, initials } from "@/lib/format";
import { vendorKey } from "@/lib/process";

export const dynamic = "force-dynamic";

export default async function Vendors({ params }: { params: Promise<{ client: string }> }) {
  const { client } = await params;
  const w = await ws();
  const [c] = await sql`select name from tallyhouse.clients where ws = ${w} and id = ${client}`;
  if (!c) notFound();
  const [spend, rules] = await Promise.all([
    sql`select data->>'vendor_name' as vendor, count(*)::int as docs, sum((data->>'total')::numeric)::float as total, max(data->>'invoice_date') as last, mode() within group (order by data->>'category') as usual
      from tallyhouse.documents where ws = ${w} and client_id = ${client} and data is not null and status in ('approved','exported','needs_review') and coalesce(data->>'currency','USD') = 'USD'
      group by 1 order by total desc nulls last`,
    sql`select * from tallyhouse.vendors where ws = ${w} and client_id = ${client}`,
  ]);
  const byKey = new Map(rules.map((r) => [r.key, r]));
  const seen = new Set(spend.map((s) => vendorKey(s.vendor ?? "")));
  return (
    <Shell title={`${c.name}: vendors and rules`} client={client}>
      <p className="muted" style={{ margin: "0 0 16px", maxWidth: "75ch" }}>
        Rules file every bill from a vendor under the same category, whatever the AI guessed, and can approve clean bills from trusted vendors without review. Change a category while reviewing and Tallyhouse offers to save it as a rule.
      </p>
      <div className="card table-card">
        <table className="t">
          <thead><tr><th>Vendor</th><th className="r">Documents</th><th className="r">Spend</th><th>Last bill</th><th>Rule</th></tr></thead>
          <tbody>
            {spend.map((s) => {
              const r = byKey.get(vendorKey(s.vendor ?? ""));
              return (
                <tr key={s.vendor}>
                  <td><span className="vcell"><span className="vlogo">{initials(s.vendor)}</span><span><b style={{ fontWeight: 600 }}>{s.vendor}</b><small>Usually {s.usual}</small></span></span></td>
                  <td className="r">{s.docs}</td>
                  <td className="r">{money(s.total)}</td>
                  <td className="nowrap">{date(s.last)}</td>
                  <td><RuleRow client={client} vendor={s.vendor} ruleKey={r?.key ?? null} category={r?.category ?? null} auto={!!r?.auto_approve} /></td>
                </tr>
              );
            })}
            {rules.filter((r) => !seen.has(r.key)).map((r) => (
              <tr key={r.key}>
                <td><span className="vcell"><span className="vlogo">{initials(r.name)}</span><span><b style={{ fontWeight: 600 }}>{r.name}</b><small>No documents yet</small></span></span></td>
                <td className="r">0</td><td /><td />
                <td><RuleRow client={client} vendor={r.name} ruleKey={r.key} category={r.category} auto={r.auto_approve} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Shell>
  );
}
