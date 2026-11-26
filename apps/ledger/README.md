# Tallyhouse Accounting: AP automation for a bookkeeping firm

Tallyhouse is a fictional bookkeeping firm with four clients (a dental practice, a bakery, an architecture studio and a yoga studio). This app is the software it runs: bills and receipts come in by email, upload or the client portal, AI reads them, the firm's rules and checks decide what a person needs to look at, the bank feed is matched, missing receipts are chased, and approved bills go out to QuickBooks. Switch between the bookkeeper (Sam Whitaker) and a client (Dr. Nina Patel) from the menu at the bottom left.

## What it does

**Firm console**
- **All clients**: what's waiting for review, ready to export and missing per client, and how many new documents passed every check without a person.
- **Documents**: drop files in, or let them arrive by email. Each is read, checked and filed in seconds. The review screen shows the original next to every field, with confidence per field, every failed check explained in plain words, and the live checks re-running as you edit. Approving moves to the next one.
- **Duplicates**: a bill with the same vendor and number (or vendor, date and total) as one already booked is stopped, with a link to the original.
- **Vendors and rules**: per-vendor category rules and "approve when clean" for trusted vendors. Change a category while reviewing and it offers to save a rule.
- **Bank feed**: transactions matched to documents automatically (exact amount, 3 days before to 14 days after the bill date). Unmatched ones become missing receipts, and one click asks the client for the receipt.
- **Reports**: spend by category and by month, top vendors, unpaid bills by due date.
- **Exports**: QuickBooks Online bill import CSV (one row per line item, mapped to the chart of accounts) or a plain CSV. Exported documents are locked so nothing is booked twice.
- **Review settings, email intake, activity log**: the confidence threshold, auto-approval, the checks, per-client inbound email webhooks, and every action with who did it.

**Client portal**: see which receipts the firm needs, upload documents, track what's been booked, and see spending.

## The pipeline

1. **Intake** (`lib/files.ts`): the file type is checked from its first bytes, not the browser's claim. Bytes are stored once by content hash.
2. **Extraction** (`lib/extract.ts`): Gemini (free tier) with structured output and a confidence score for every field. It copies what's printed and never fixes numbers, so errors on the document stay visible.
3. **Schema check**: zod rejects anything malformed before it reaches the books.
4. **Firm logic** (`lib/process.ts`): vendor rules, duplicate detection, then the bookkeeping checks in `lib/schema.ts` (line math, subtotal, total with tax and tip, real dates, due after issue, required fields, low confidence).
5. **Decision**: clean documents are approved automatically (a setting); anything else goes to review with the reasons.
6. **Matching** (`lib/matching.ts`): approved documents are matched to bank and card lines, which closes any open receipt request.

## Checks

`npm test -w ledger` runs the validation rules and an end-to-end check of the steps after extraction against the database: the re-sent invoice is caught as a duplicate, the vendor rule sets its category, a clean bill is auto-approved and matched to its card charge, and unmatched purchases stay as missing receipts.

## Sample data

`npm run samples -w ledger` renders every document with headless Chrome from `lib/history.ts`, the single source for both the files and the seeded values. `npm run seed -w ledger -- --process` builds the template workspace and runs the new samples through the real extraction.

Sample data only. Portfolio project by Promise Okafor.
