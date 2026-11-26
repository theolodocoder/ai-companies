import { sql } from "@ai/core/db";
import { ws } from "@/lib/session";

export async function GET() {
  const rows = await sql`select to_char(s.month, 'YYYY-MM') as month, pr.name, s.rent_collected, s.management_fee, s.repairs, s.payout
    from larkspur.owner_statements s join larkspur.properties pr on pr.ws = s.ws and pr.id = s.property_id where s.ws = ${await ws()} order by s.month desc, pr.name`;
  const q = (v: unknown) => `"${String(v).replace(/"/g, '""')}"`;
  const csv = ["month,property,rent_collected,management_fee,repairs,payout", ...rows.map((r) => [r.month, r.name, r.rent_collected, r.management_fee, r.repairs, r.payout].map(q).join(","))].join("\r\n");
  return new Response(csv + "\r\n", { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="larkspur-owner-statements.csv"' } });
}
