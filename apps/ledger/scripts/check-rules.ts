// Self-check for the validation rules. Usage: node scripts/check-rules.ts
import assert from "node:assert/strict";
import { validate, type Extracted } from "../lib/schema.ts";

const base: Extracted = {
  document_type: "invoice", vendor_name: "Maple & Rowe Plumbing", vendor_tax_id: null, invoice_number: "1187",
  invoice_date: "2026-11-18", due_date: "2026-12-02", currency: "USD", category: "Repairs and maintenance",
  line_items: [{ description: "Call-out", quantity: 1, unit_price: 185, amount: 185 }, { description: "Labor", quantity: 3, unit_price: 125, amount: 375 }],
  subtotal: 560, tax: 0, tip: null, total: 560,
};
const today = new Date("2026-11-26");
assert.deepEqual(validate(base, {}, today), []);
assert.match(validate({ ...base, subtotal: 506, total: 506 }, {}, today)[0].message, /add up to \$560\.00/);
assert.equal(validate({ ...base, total: 600 }, {}, today)[0].field, "total");
assert.equal(validate({ ...base, due_date: "2026-11-01" }, {}, today)[0].field, "due_date");
assert.equal(validate({ ...base, invoice_date: "2027-03-01", due_date: null }, {}, today)[0].message, "Date is in the future");
assert.equal(validate({ ...base, line_items: [{ description: "x", quantity: 3, unit_price: 125, amount: 365 }], subtotal: 365, total: 365 }, {}, today)[0].field, "line_items");
assert.equal(validate(base, { vendor_name: 0.5 }, today)[0].kind, "confidence");
assert.deepEqual(validate({ ...base, document_type: "receipt", invoice_number: null, tip: 13, total: 573 }, {}, today), []);
console.log("rules ok");
