import { sql } from "@ai/core/db";
import { BusyError } from "@ai/core/gemini";
import { spend } from "@ai/core/limit";
import { addDocument, FileError, MAX_BYTES } from "@/lib/files";
import { processDocument } from "@/lib/process";
import { PERSONA, PORTAL_CLIENT, role, ws } from "@/lib/session";

export const maxDuration = 60;

/**
 * Upload one file (multipart "file", plus "client" for the firm) or retry one document ("retry" = id), then read it.
 * The portal can only upload to its own client.
 */
export async function POST(req: Request) {
  const w = await ws();
  const r = await role();
  const form = await req.formData().catch(() => null);
  if (!form) return Response.json({ error: "Send the file as form data." }, { status: 400 });

  let id = Number(form.get("retry")) || 0;
  if (id) {
    const [d] = await sql`select client_id from tallyhouse.documents where ws = ${w} and id = ${id}`;
    if (!d || (r === "client" && d.client_id !== PORTAL_CLIENT)) return Response.json({ error: "Document not found." }, { status: 404 });
  } else {
    const file = form.get("file");
    const client = r === "client" ? PORTAL_CLIENT : String(form.get("client") ?? "");
    const [c] = await sql`select 1 from tallyhouse.clients where ws = ${w} and id = ${client}`;
    if (!c) return Response.json({ error: "Pick a client." }, { status: 400 });
    if (!(file instanceof File)) return Response.json({ error: "Choose a file to upload." }, { status: 400 });
    if (file.size > MAX_BYTES) return Response.json({ error: `${file.name} is over 4 MB.` }, { status: 413 });
    try {
      id = await addDocument(w, client, file.name || "upload", Buffer.from(await file.arrayBuffer()), r === "client" ? "portal" : "upload", PERSONA[r].name);
    } catch (e) {
      return Response.json({ error: e instanceof FileError ? e.message : "Couldn't save the file." }, { status: 415 });
    }
  }

  try {
    await spend({ app: "tallyhouse", perVisitor: 12, windowMinutes: 10, perDay: Number(process.env.DAILY_EXTRACTIONS ?? 150) });
    await processDocument(w, id);
    return Response.json({ id });
  } catch (e) {
    if (e instanceof BusyError) {
      await sql`update tallyhouse.documents set status = 'failed', error = 'busy' where ws = ${w} and id = ${id}`;
      return Response.json({ id, busy: true, retryAfter: e.retryAfterSeconds }, { status: 429 });
    }
    return Response.json({ id, error: "We saved the file but couldn't read it. Try again, or enter it by hand." }, { status: 422 });
  }
}
