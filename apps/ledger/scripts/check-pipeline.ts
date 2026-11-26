// Checks the deterministic steps after extraction on a throwaway copy of the template:
// vendor rules, duplicate detection and bank matching. Usage: node scripts/check-pipeline.ts (local database)
import assert from "node:assert/strict";
import { sql } from "@ai/core/db";
import { finalize } from "../lib/process.ts";
import { matchTransactions } from "../lib/matching.ts";
import type { Extracted } from "../lib/schema.ts";

const ws = "99999999-9999-4999-8999-999999999999";
await sql`delete from tallyhouse.workspaces where id = ${ws}`;
await sql`select tallyhouse.ensure_workspace(${ws})`;
const doc = async (file: string) => Number((await sql`select id from tallyhouse.documents where ws = ${ws} and filename = ${file}`)[0].id);

// 1. The re-sent Coastline invoice is flagged as a duplicate of the booked one, and the vendor rule sets the category.
const resent: Extracted = {
  document_type: "invoice", vendor_name: "Coastline Dental Supply", vendor_tax_id: null, invoice_number: "CDS-55021", invoice_date: "2026-11-06", due_date: "2026-12-06",
  currency: "USD", category: "Office supplies",
  line_items: [{ description: "Fluoride varnish", quantity: 2, unit_price: 96, amount: 192 }, { description: "Saliva ejectors", quantity: 2, unit_price: 31.5, amount: 63 }, { description: "Cotton rolls", quantity: 1, unit_price: 43.5, amount: 43.5 }],
  subtotal: 298.5, tax: 0, tip: null, total: 298.5,
};
const f = await finalize(ws, "GFD", await doc("coastline-dental-supply-CDS-55021-resent.pdf"), resent, {});
assert.equal(f.issues[0].kind, "duplicate", "re-sent invoice is a duplicate");
assert.equal(f.duplicateOf, await doc("coastline-dental-supply-CDS-55021.pdf"));
assert.equal(f.data.category, "Clinical supplies", "vendor rule overrides the category");
assert.equal(f.status, "needs_review");

// 2. A clean bill with no duplicate is approved automatically.
const bright: Extracted = { ...resent, vendor_name: "Brightline Office Supply", invoice_number: "INV-20931", invoice_date: "2026-11-12", due_date: "2026-12-12", category: "Office supplies",
  line_items: [{ description: "Copy paper", quantity: 3, unit_price: 54.99, amount: 164.97 }, { description: "Gloves", quantity: 12, unit_price: 18.5, amount: 222 }, { description: "Toner", quantity: 2, unit_price: 89, amount: 178 }, { description: "Sticky notes", quantity: 1, unit_price: 21.75, amount: 21.75 }],
  subtotal: 586.72, tax: 41.07, total: 627.79 };
const id = await doc("brightline-office-supply-INV-20931.pdf");
const g = await finalize(ws, "GFD", id, bright, {});
assert.deepEqual(g.issues, []);
assert.equal(g.status, "approved");

// 3. Once approved, it matches the card line for $627.79.
await sql`update tallyhouse.documents set status = 'approved', data = ${sql.json(g.data)} where ws = ${ws} and id = ${id}`;
assert.equal(await matchTransactions(ws, "GFD"), 1);
const [t] = await sql`select document_id, status from tallyhouse.transactions where ws = ${ws} and description like '%BRIGHTLINE%' and amount = 627.79`;
assert.equal(t.status, "matched");
assert.equal(Number(t.document_id), id);
// 4. Purchases with no document stay unmatched (missing receipts).
const [{ n }] = await sql`select count(*)::int as n from tallyhouse.transactions where ws = ${ws} and client_id = 'GFD' and status in ('unmatched', 'requested')`;
assert.equal(n, 7);

await sql`delete from tallyhouse.workspaces where id = ${ws}`;
await sql.end();
console.log("pipeline ok");
