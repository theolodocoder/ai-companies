import { createHash } from "node:crypto";
import { sql } from "@ai/core/db";

/** Sniffs the real file type from its first bytes instead of trusting the browser. */
export function sniff(b: Buffer): string | null {
  if (b.subarray(0, 4).toString("latin1") === "%PDF") return "application/pdf";
  if (b[0] === 0x89 && b.subarray(1, 4).toString("latin1") === "PNG") return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

export const MAX_BYTES = 4 * 1024 * 1024;

/** A problem with the upload itself, safe to show to the person. */
export class FileError extends Error {}

/** Stores the bytes once (content-addressed) and adds a queued document for the client. Returns the document id. */
export async function addDocument(ws: string, client: string, filename: string, bytes: Buffer, source: "upload" | "email" | "portal" | "history", by: string) {
  const mime = sniff(bytes);
  if (!mime) throw new FileError("Upload a PDF, PNG, JPG or WebP file.");
  if (bytes.length > MAX_BYTES) throw new FileError("Files can be up to 4 MB.");
  const [{ n }] = await sql`select count(*)::int as n from tallyhouse.documents where ws = ${ws}`;
  if (n >= 120) throw new FileError("This sandbox is full. Reset it from the sidebar to start again.");
  const sha = createHash("sha256").update(bytes).digest("hex");
  await sql`insert into tallyhouse.files (sha, mime, size, bytes) values (${sha}, ${mime}, ${bytes.length}, ${bytes}) on conflict (sha) do nothing`;
  const [row] = await sql`insert into tallyhouse.documents (ws, id, client_id, file_sha, filename, mime, size, source, uploaded_by)
    select ${ws}, coalesce(max(id), 0) + 1, ${client}, ${sha}, ${filename.slice(0, 120)}, ${mime}, ${bytes.length}, ${source}, ${by} from tallyhouse.documents where ws = ${ws}
    returning id`;
  return Number(row.id);
}
