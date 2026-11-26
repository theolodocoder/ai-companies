// Builds the template workspace every visitor's sandbox is copied from.
// Usage: npm run seed -w ledger            (adds the sample documents as queued)
//        npm run seed -w ledger -- --process   (also runs them through the real AI extraction; needs GEMINI_API_KEY)
import { readFileSync } from "node:fs";
import { sql } from "@ai/core/db";
import { CLIENTS, HISTORY, totals, type ClientId } from "../lib/history.ts";
import { SAMPLES } from "../lib/samples.ts";
import { addDocument } from "../lib/files.ts";
import { processDocument, vendorKey } from "../lib/process.ts";

const T = "00000000-0000-0000-0000-000000000000";
const BOOKKEEPER = "Sam Whitaker";
for (const t of ["audit_log", "exports", "receipt_requests", "transactions", "documents", "vendors", "clients"]) await sql.unsafe(`delete from tallyhouse.${t} where ws = '${T}'`);
await sql`delete from tallyhouse.workspaces where id <> ${T}`;

const since: Record<ClientId, string> = { GFD: "2023-02-01", HBK: "2022-08-15", NSA: "2024-04-01", JYG: "2025-01-10" };
for (const [id, c] of Object.entries(CLIENTS)) await sql`insert into tallyhouse.clients values (${T}, ${id}, ${c.name}, ${c.industry}, ${c.contact}, ${c.email}, ${c.city}, ${since[id as ClientId]})`;

// Vendor rules the firm has built up. Coastline's rule is why the scan always lands in Clinical supplies.
const rules: [ClientId, string, string, boolean][] = [
  ["GFD", "Coastline Dental Supply", "Clinical supplies", true], ["GFD", "Cascade Power & Light", "Utilities", true], ["GFD", "Alder Street Properties", "Rent", false],
  ["GFD", "Pacific Northwest Dental Lab", "Professional services", false], ["GFD", "Maple & Rowe Plumbing", "Repairs and maintenance", false],
  ["HBK", "Valley Mill Flour Co.", "Ingredients and packaging", true], ["HBK", "Sunrise Dairy", "Ingredients and packaging", true], ["NSA", "Vectorline Software", "Software", true],
];
for (const [c, name, cat, auto] of rules) await sql`insert into tallyhouse.vendors (ws, client_id, key, name, category, auto_approve) values (${T}, ${c}, ${vendorKey(name)}, ${name}, ${cat}, ${auto})`;

// Booked history, with the exact values printed on each document.
const exportIds: Partial<Record<ClientId, number>> = {};
let exportN = 0;
for (const h of HISTORY) {
  const bytes = readFileSync(new URL(`../samples/history/${h.file}`, import.meta.url));
  const id = await addDocument(T, h.client, h.file, bytes, "history", BOOKKEEPER);
  const t = totals(h);
  const data = {
    document_type: h.type, vendor_name: h.vendor, vendor_tax_id: null, invoice_number: h.number, invoice_date: h.date, due_date: h.due, currency: "USD", category: h.category,
    line_items: h.lines.map(([description, quantity, unit_price]) => ({ description, quantity, unit_price, amount: Math.round(quantity * unit_price * 100) / 100 })),
    subtotal: t.subtotal, tax: t.tax, tip: t.tip, total: t.total,
  };
  if (h.status === "exported" && !exportIds[h.client]) {
    exportIds[h.client] = ++exportN;
    await sql`insert into tallyhouse.exports values (${T}, ${exportN}, ${h.client}, '2026-11-16 17:30-08', 'QuickBooks Online bills CSV', 0, 0, ${BOOKKEEPER})`;
  }
  await sql`update tallyhouse.documents set status = ${h.status}, data = ${sql.json(data)}, approved_by = ${BOOKKEEPER}, approved_at = ${h.date}::date + 2,
      uploaded_at = ${h.date}::date + 1, export_id = ${h.status === "exported" ? exportIds[h.client]! : null} where ws = ${T} and id = ${id}`;
  // The bank or card line that paid it (ACH a few days after the bill, cards the next day). Unpaid bills have none yet.
  if (h.paid === "Unpaid") continue;
  const desc = `${h.paid.startsWith("ACH") ? "ACH DEBIT" : "CARD " + h.paid.split(" ")[1]} ${h.vendor.toUpperCase().replace(/[^A-Z0-9 &]/g, "").slice(0, 22)}`;
  await sql`insert into tallyhouse.transactions (ws, id, client_id, posted, description, amount, account, document_id, status)
    select ${T}, coalesce(max(id), 0) + 1, ${h.client}, ${h.date}::date + ${h.paid === "ACH" ? (h.category === "Rent" ? 2 : 5) : 1}::int, ${desc}, ${t.total}, ${h.paid}, ${id}, 'matched'
    from tallyhouse.transactions where ws = ${T}`;
}
await sql`update tallyhouse.exports e set doc_count = x.n, total = x.total from (select export_id, count(*)::int as n, sum((data->>'total')::numeric) as total from tallyhouse.documents where ws = ${T} and export_id is not null group by 1) x where e.ws = ${T} and e.id = x.export_id`;

// Card and bank lines for the new samples (they match once the documents are approved), plus purchases with no receipt yet.
const lines: [ClientId, string, string, number, string][] = [
  ["GFD", "2026-11-03", "CARD 4417 CLOUDVANE SOFTWARE", 1680.0, "Visa 4417"],
  ["GFD", "2026-11-21", "CARD 4417 HARBOR STREET CAFE", 84.75, "Visa 4417"],
  ["GFD", "2026-11-22", "CARD 4417 METRO CAB CO", 48.6, "Visa 4417"],
  ["GFD", "2026-11-14", "CARD 4417 BRIGHTLINE OFFICE", 627.79, "Visa 4417"],
  ["GFD", "2026-11-18", "CARD 4417 AMZN MKTP US", 42.18, "Visa 4417"],
  ["GFD", "2026-11-20", "CARD 4417 SHELL OIL 57442", 61.4, "Visa 4417"],
  ["GFD", "2026-11-21", "CARD 4417 COSTCO WHSE #0012", 214.77, "Visa 4417"],
  ["GFD", "2026-11-15", "CARD 4417 ZOOM.US", 15.99, "Visa 4417"],
  ["HBK", "2026-11-19", "ACH DEBIT RESTAURANT DEPOT", 388.12, "ACH"],
  ["NSA", "2026-11-17", "CARD 1009 HOME DEPOT 4410", 127.36, "Amex 1009"],
  ["JYG", "2026-11-20", "CARD 2210 TRADER JOES 551", 34.2, "Visa 2210"],
];
for (const [c, posted, desc, amount, acct] of lines)
  await sql`insert into tallyhouse.transactions (ws, id, client_id, posted, description, amount, account) select ${T}, coalesce(max(id), 0) + 1, ${c}, ${posted}, ${desc}, ${amount}, ${acct} from tallyhouse.transactions where ws = ${T}`;
const [costco] = await sql`select id from tallyhouse.transactions where ws = ${T} and description like '%COSTCO%'`;
await sql`update tallyhouse.transactions set status = 'requested' where ws = ${T} and id = ${costco.id}`;
await sql`insert into tallyhouse.receipt_requests (ws, id, client_id, transaction_id, message, created_at) values (${T}, 1, 'GFD', ${costco.id}, 'Hi Nina, can you upload the Costco receipt from Nov 21 ($214.77)? We need it to book the expense.', now() - interval '2 days')`;

// New documents waiting for the firm.
let i = 0;
for (const s of SAMPLES) {
  const bytes = readFileSync(new URL(`../public/samples/${s.file}`, import.meta.url));
  const id = await addDocument(T, "GFD", s.file, bytes, s.source, s.source === "portal" ? "Dr. Nina Patel" : "ap@greenleafdental.example");
  await sql`update tallyhouse.documents set uploaded_at = now() - ${`${(SAMPLES.length - i++) * 9} minutes`}::interval where ws = ${T} and id = ${id}`;
  if (process.argv.includes("--process")) {
    for (let attempt = 0; ; attempt++) {
      try {
        await processDocument(T, id);
        break;
      } catch (e) {
        if (attempt > 3) throw e;
        await new Promise((r) => setTimeout(r, 20000));
      }
    }
    const [d] = await sql`select status, issues from tallyhouse.documents where ws = ${T} and id = ${id}`;
    console.log(s.file, d.status, d.issues.map((x: { message: string }) => x.message));
    await new Promise((r) => setTimeout(r, 6000));
  }
}
const [{ docs }] = await sql`select count(*)::int as docs from tallyhouse.documents where ws = ${T}`;
console.log(`template ready: ${docs} documents${process.argv.includes("--process") ? "" : " (samples queued, run with --process to extract them)"}`);
await sql.end();
