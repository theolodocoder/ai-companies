import { z } from "zod";
import { sql } from "@ai/core/db";
import { ACCOUNT, type Category } from "@/lib/schema";
import { role, ws } from "@/lib/session";

// Quotes every cell, and stops spreadsheet formula injection (cells starting with = + - @).
const cell = (v: unknown) => {
  let s = v === null || v === undefined ? "" : String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};
const csv = (rows: unknown[][]) => rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
const us = (iso: string | null) => (iso ? `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)}` : "");

type Doc = { id: number; filename: string; data: any; approved_by: string };

/** QuickBooks Online bill import layout: one row per line item, with the account each category posts to. */
function qbo(docs: Doc[]) {
  const rows: unknown[][] = [["Bill No.", "Supplier", "Bill Date", "Due Date", "Account", "Line Description", "Line Amount", "Currency", "Memo"]];
  for (const d of docs) {
    const x = d.data;
    const account = `${ACCOUNT[x.category as Category] ?? "6990"} ${x.category ?? "Other"}`;
    const items = x.line_items?.length ? x.line_items : [{ description: x.category, amount: x.subtotal ?? x.total }];
    items.forEach((l: { description: string; amount: number | null }) => rows.push([x.invoice_number ?? `RCPT-${d.id}`, x.vendor_name, us(x.invoice_date), us(x.due_date ?? x.invoice_date), account, l.description, l.amount, x.currency, `Tallyhouse document ${d.id}`]));
    if (x.tax) rows.push([x.invoice_number ?? `RCPT-${d.id}`, x.vendor_name, us(x.invoice_date), us(x.due_date ?? x.invoice_date), account, "Sales tax", x.tax, x.currency, `Tallyhouse document ${d.id}`]);
    if (x.tip) rows.push([x.invoice_number ?? `RCPT-${d.id}`, x.vendor_name, us(x.invoice_date), us(x.due_date ?? x.invoice_date), account, "Tip", x.tip, x.currency, `Tallyhouse document ${d.id}`]);
  }
  return csv(rows);
}

function plain(docs: Doc[]) {
  return csv([
    ["document_id", "file", "type", "vendor", "invoice_number", "date", "due_date", "category", "account", "currency", "subtotal", "tax", "tip", "total", "approved_by"],
    ...docs.map((d) => {
      const x = d.data;
      return [d.id, d.filename, x.document_type, x.vendor_name, x.invoice_number, x.invoice_date, x.due_date, x.category, ACCOUNT[x.category as Category], x.currency, x.subtotal, x.tax, x.tip, x.total, d.approved_by];
    }),
  ]);
}

const FORMATS = { qbo: "QuickBooks Online bills CSV", csv: "Plain CSV" } as const;

/** POST: export every approved document for a client and mark them exported. */
export async function POST(req: Request) {
  if ((await role()) !== "firm") return Response.json({ error: "Only the firm can export." }, { status: 403 });
  const p = z.object({ client: z.string().max(10), format: z.enum(["qbo", "csv"]) }).safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ error: "Pick a client and a format." }, { status: 400 });
  const w = await ws();
  const id = await sql.begin(async (tx) => {
    const docs = await tx`select id, data from tallyhouse.documents where ws = ${w} and client_id = ${p.data.client} and status = 'approved' for update`;
    if (!docs.length) return null;
    const total = docs.reduce((s, d) => s + Number(d.data.total ?? 0), 0);
    const [{ id }] = await tx`insert into tallyhouse.exports (ws, id, client_id, format, doc_count, total, by_user)
      select ${w}, coalesce(max(id), 0) + 1, ${p.data.client}, ${FORMATS[p.data.format]}, ${docs.length}, ${total}, 'Sam Whitaker' from tallyhouse.exports where ws = ${w} returning id`;
    await tx`update tallyhouse.documents set status = 'exported', export_id = ${id} where ws = ${w} and id in ${tx(docs.map((d) => d.id))}`;
    await tx`insert into tallyhouse.audit_log (ws, actor, kind, summary, client_id) values (${w}, 'Sam Whitaker', 'exported', ${`Exported ${docs.length} documents (${FORMATS[p.data.format]})`}, ${p.data.client})`;
    return Number(id);
  });
  if (!id) return Response.json({ error: "Nothing approved to export yet." }, { status: 409 });
  return Response.json({ id, url: `/api/export?id=${id}&format=${p.data.format}` });
}

/** GET ?id=&format=: download an export again. */
export async function GET(req: Request) {
  if ((await role()) !== "firm") return new Response("Not found", { status: 404 });
  const u = new URL(req.url);
  const id = Number(u.searchParams.get("id"));
  const format = u.searchParams.get("format") === "csv" ? "csv" : "qbo";
  const w = await ws();
  const [e] = await sql`select e.*, c.name from tallyhouse.exports e join tallyhouse.clients c on c.ws = e.ws and c.id = e.client_id where e.ws = ${w} and e.id = ${id}`;
  if (!e) return new Response("Not found", { status: 404 });
  const docs = (await sql`select id, filename, data, approved_by from tallyhouse.documents where ws = ${w} and export_id = ${id} order by id`) as unknown as Doc[];
  const name = `${String(e.name).toLowerCase().replace(/[^a-z0-9]+/g, "-")}-export-${id}-${format}.csv`;
  return new Response(format === "qbo" ? qbo(docs) : plain(docs), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"` } });
}
