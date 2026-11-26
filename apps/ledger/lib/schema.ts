import { z } from "zod";

// Shared by the server (after extraction) and the browser (while a reviewer edits).

export const CATEGORIES = ["Clinical supplies", "Office supplies", "Software", "Repairs and maintenance", "Professional services", "Meals", "Travel", "Utilities", "Equipment", "Rent", "Ingredients and packaging", "Printing", "Marketing", "Other"] as const;
export type Category = (typeof CATEGORIES)[number];
/** Ledger account codes each category posts to (shared chart of accounts). */
export const ACCOUNT: Record<Category, string> = {
  "Clinical supplies": "5010", "Ingredients and packaging": "5020", "Office supplies": "6110", Software: "6120", Printing: "6130", "Repairs and maintenance": "6210",
  "Professional services": "6310", Marketing: "6410", Meals: "6510", Travel: "6520", Utilities: "6610", Rent: "6710", Equipment: "1510", Other: "6990",
};
export const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD", "NGN", "JPY", "CHF", "MXN"] as const;

const money = z.number().finite().nullable();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").nullable();

export const LineItem = z.object({ description: z.string(), quantity: z.number().nullable(), unit_price: money, amount: money });
export const Extracted = z.object({
  document_type: z.enum(["invoice", "receipt", "other"]),
  vendor_name: z.string().nullable(),
  vendor_tax_id: z.string().nullable(),
  invoice_number: z.string().nullable(),
  invoice_date: isoDate,
  due_date: isoDate,
  currency: z.string().nullable(),
  category: z.enum(CATEGORIES).nullable().catch(null),
  line_items: z.array(LineItem),
  subtotal: money,
  tax: money,
  tip: money,
  total: money,
});
export type Extracted = z.infer<typeof Extracted>;
export type FieldKey = Exclude<keyof Extracted, "line_items"> | "line_items";
export type Issue = { field: FieldKey; message: string; kind: "check" | "confidence" | "missing" | "duplicate" };

export const FIELDS: { key: Exclude<FieldKey, "line_items">; label: string; type: "text" | "date" | "money" | "select" }[] = [
  { key: "vendor_name", label: "Vendor", type: "text" },
  { key: "document_type", label: "Type", type: "select" },
  { key: "invoice_number", label: "Invoice number", type: "text" },
  { key: "invoice_date", label: "Date", type: "date" },
  { key: "due_date", label: "Due date", type: "date" },
  { key: "vendor_tax_id", label: "Vendor tax ID", type: "text" },
  { key: "currency", label: "Currency", type: "select" },
  { key: "category", label: "Expense category", type: "select" },
  { key: "subtotal", label: "Subtotal", type: "money" },
  { key: "tax", label: "Tax", type: "money" },
  { key: "tip", label: "Tip", type: "money" },
  { key: "total", label: "Total", type: "money" },
];

/** Fields below this confidence go to a person, even if every check passes. */
export const MIN_CONFIDENCE = 0.8;

const cents = (n: number) => Math.round(n * 100);
const fmt = (n: number, cur: string | null) => {
  try {
    return n.toLocaleString("en-US", { style: "currency", currency: cur && CURRENCIES.includes(cur as never) ? cur : "USD" });
  } catch {
    return n.toFixed(2);
  }
};

/** Business rules a bookkeeper would check by hand. Returns every problem found. */
export function validate(d: Extracted, confidence: Partial<Record<FieldKey, number>> = {}, today = new Date(), minConfidence = MIN_CONFIDENCE): Issue[] {
  const issues: Issue[] = [];
  const add = (field: FieldKey, message: string, kind: Issue["kind"] = "check") => issues.push({ field, message, kind });

  if (!d.vendor_name?.trim()) add("vendor_name", "Vendor is missing", "missing");
  if (!d.invoice_date) add("invoice_date", "Date is missing", "missing");
  if (d.total === null) add("total", "Total is missing", "missing");
  if (!d.currency) add("currency", "Currency is missing", "missing");
  else if (!CURRENCIES.includes(d.currency as never)) add("currency", `${d.currency} isn't a supported currency code`);
  if (d.document_type === "invoice" && !d.invoice_number?.trim()) add("invoice_number", "Invoices need an invoice number", "missing");
  if (!d.category) add("category", "Pick an expense category", "missing");

  const day = (s: string) => new Date(`${s}T00:00:00Z`);
  if (d.invoice_date) {
    const t = day(d.invoice_date);
    if (isNaN(+t)) add("invoice_date", "Not a real date");
    else if (t.getTime() > today.getTime() + 864e5) add("invoice_date", "Date is in the future");
    else if (t.getUTCFullYear() < 2000) add("invoice_date", "Date looks wrong");
  }
  if (d.due_date && d.invoice_date && day(d.due_date) < day(d.invoice_date)) add("due_date", "Due date is before the invoice date");

  d.line_items.forEach((l, i) => {
    if (l.quantity !== null && l.unit_price !== null && l.amount !== null && cents(l.quantity * l.unit_price) !== cents(l.amount))
      add("line_items", `Line ${i + 1}: ${l.quantity} × ${fmt(l.unit_price, d.currency)} is ${fmt(l.quantity * l.unit_price, d.currency)}, not ${fmt(l.amount, d.currency)}`);
  });
  const amounts = d.line_items.map((l) => l.amount).filter((a): a is number => a !== null);
  if (amounts.length && d.subtotal !== null) {
    const sum = amounts.reduce((s, a) => s + a, 0);
    if (cents(sum) !== cents(d.subtotal)) add("subtotal", `Line items add up to ${fmt(sum, d.currency)}, but the subtotal says ${fmt(d.subtotal, d.currency)}`);
  }
  if (d.total !== null) {
    const base = d.subtotal ?? (amounts.length ? amounts.reduce((s, a) => s + a, 0) : null);
    if (base !== null) {
      const expected = base + (d.tax ?? 0) + (d.tip ?? 0);
      if (cents(expected) !== cents(d.total)) add("total", `Subtotal, tax and tip come to ${fmt(expected, d.currency)}, but the total says ${fmt(d.total, d.currency)}`);
    }
  }

  for (const [field, c] of Object.entries(confidence) as [FieldKey, number][]) {
    if (c < minConfidence && !issues.some((x) => x.field === field)) add(field, `Hard to read (${Math.round(c * 100)}% sure)`, "confidence");
  }
  return issues;
}
