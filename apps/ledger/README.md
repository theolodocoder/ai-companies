# Tallyhouse Accounting: invoice and receipt extraction

Tallyhouse is a fictional bookkeeping firm. Its client, a dental practice, sends a mix of PDF invoices, phone photos of receipts and scanned paper. Tallyhouse reads each one into structured data, checks it the way a bookkeeper would, sends anything uncertain to a review queue, and exports approved documents to CSV.

## Pipeline

1. **Upload** (PDF, PNG, JPG or WebP up to 4 MB). The file type is checked from its first bytes, not the browser's claim.
2. **Extract** with Gemini (free tier) using structured output: vendor, invoice number, dates, currency, category, line items, subtotal, tax, tip, total, and a confidence score for every field. The prompt says to copy what's printed and never fix numbers, so errors on the document stay visible.
3. **Schema check** with zod. Anything that doesn't fit the schema is rejected before it reaches the books.
4. **Business rules** in `lib/schema.ts`: quantity times unit price equals each line, lines add up to the subtotal, subtotal plus tax plus tip equals the total, dates are real and not in the future, the due date isn't before the invoice date, the currency is a known code, invoices have a number.
5. **Review queue.** A document with any failed rule or any field under 80% confidence goes to Needs review, with the reason shown next to the field. The same rules re-run live in the browser as the reviewer edits. Clean documents are approved automatically.
6. **Export** approved documents to CSV. Cells are quoted and guarded against spreadsheet formula injection.

## Sample documents

`public/samples` has seven fictional documents, rendered by `scripts/make-samples.mjs`: clean PDF invoices, a EUR invoice with German date format and VAT, a plumber's invoice whose printed subtotal doesn't match its lines, a restaurant receipt with a tip, a faded taxi receipt photo, and a grey, tilted scan with a handwritten note and no due date.

`npm test -w ledger` checks the validation rules.

Sample data only. Portfolio project by Promise Okafor.
