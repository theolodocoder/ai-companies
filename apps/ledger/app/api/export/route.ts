import { sql } from "@ai/core/db";
import { workspaceId } from "@ai/core/workspace";

const COLS = ["document_id", "file", "type", "vendor", "invoice_number", "date", "due_date", "category", "currency", "subtotal", "tax", "tip", "total", "approved_by", "edited_fields"];

// Quotes every cell, and stops spreadsheet formula injection (cells starting with = + - @).
const cell = (v: unknown) => {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s) && typeof v === "string") s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

export async function GET() {
  const ws = await workspaceId();
  const docs = await sql`select id, filename, data, approved_by, edited_fields from tallyhouse.documents where ws = ${ws} and status = 'approved' order by id`;
  const rows = docs.map((d) => {
    const x = d.data;
    return [d.id, d.filename, x.document_type, x.vendor_name, x.invoice_number, x.invoice_date, x.due_date, x.category, x.currency, x.subtotal, x.tax, x.tip, x.total, d.approved_by, d.edited_fields.join(" ")].map(cell).join(",");
  });
  return new Response([COLS.join(","), ...rows].join("\r\n") + "\r\n", {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="tallyhouse-approved-${new Date().toISOString().slice(0, 10)}.csv"` },
  });
}
