import { sql } from "@ai/core/db";
import { BusyError } from "@ai/core/gemini";
import { extract } from "./extract";

/** Sniffs the real file type from its first bytes instead of trusting the browser. */
export function sniff(b: Buffer): string | null {
  if (b.subarray(0, 4).toString("latin1") === "%PDF") return "application/pdf";
  if (b[0] === 0x89 && b.subarray(1, 4).toString("latin1") === "PNG") return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

/** Runs extraction for a stored document and saves the result. Throws BusyError up to the caller. */
export async function processDocument(ws: string, id: number) {
  const [doc] = await sql`select bytes, mime from tallyhouse.documents where ws = ${ws} and id = ${id}`;
  if (!doc) throw new Error("not found");
  await sql`update tallyhouse.documents set status = 'processing', error = null where ws = ${ws} and id = ${id}`;
  try {
    const r = await extract(Buffer.from(doc.bytes), doc.mime);
    const clean = r.issues.length === 0;
    await sql`update tallyhouse.documents set
        status = ${clean ? "approved" : "needs_review"}, data = ${sql.json(r.data)}, confidence = ${sql.json(r.confidence)},
        issues = ${sql.json(r.issues)}, model = ${r.model}, ms = ${r.ms},
        approved_at = ${clean ? sql`now()` : null}, approved_by = ${clean ? "Auto-check" : null}, edited_fields = '{}'
      where ws = ${ws} and id = ${id}`;
  } catch (e) {
    const busy = e instanceof BusyError;
    await sql`update tallyhouse.documents set status = 'failed', error = ${busy ? "busy" : "We couldn't read this document. Try a clearer copy."} where ws = ${ws} and id = ${id}`;
    if (!busy) console.error("extract failed", e);
    throw e;
  }
}
