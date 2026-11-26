import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { sql } from "@ai/core/db";
import { BusyError } from "@ai/core/gemini";
import { spend } from "@ai/core/limit";
import { workspaceId } from "@ai/core/workspace";
import { processDocument, sniff } from "@/lib/process";
import { SAMPLES } from "@/lib/samples";

export const maxDuration = 60;
const MAX = 4 * 1024 * 1024;

/** Accepts an upload (multipart "file"), a sample name ("sample"), or a retry ("retry" = document id). */
export async function POST(req: Request) {
  const ws = await workspaceId();
  await sql`select tallyhouse.ensure_workspace(${ws})`;
  const form = await req.formData().catch(() => null);
  if (!form) return Response.json({ error: "Send the file as form data." }, { status: 400 });

  let id: number;
  const retry = Number(form.get("retry"));
  if (retry) {
    const [d] = await sql`select id from tallyhouse.documents where ws = ${ws} and id = ${retry}`;
    if (!d) return Response.json({ error: "Document not found." }, { status: 404 });
    id = retry;
  } else {
    let name: string, bytes: Buffer;
    const sample = form.get("sample");
    const file = form.get("file");
    if (typeof sample === "string") {
      if (!SAMPLES.some((s) => s.file === sample)) return Response.json({ error: "Unknown sample." }, { status: 400 });
      name = sample;
      bytes = await readFile(join(process.cwd(), "public", "samples", sample));
    } else if (file instanceof File) {
      if (file.size > MAX) return Response.json({ error: "Files can be up to 4 MB." }, { status: 413 });
      name = file.name.slice(0, 120) || "upload";
      bytes = Buffer.from(await file.arrayBuffer());
    } else return Response.json({ error: "Choose a file to upload." }, { status: 400 });
    const mime = sniff(bytes);
    if (!mime) return Response.json({ error: "Upload a PDF, PNG, JPG or WebP file." }, { status: 415 });
    const [{ n }] = await sql`select count(*)::int as n from tallyhouse.documents where ws = ${ws}`;
    if (n >= 40) return Response.json({ error: "This sandbox holds 40 documents. Delete some or reset it." }, { status: 409 });
    [{ id }] = await sql`insert into tallyhouse.documents (ws, filename, mime, size, bytes) values (${ws}, ${name}, ${mime}, ${bytes.length}, ${bytes}) returning id`;
    id = Number(id);
  }

  try {
    await spend({ app: "tallyhouse", perVisitor: 10, windowMinutes: 10, perDay: Number(process.env.DAILY_EXTRACTIONS ?? 150) });
    await processDocument(ws, id);
    return Response.json({ id });
  } catch (e) {
    if (e instanceof BusyError) {
      await sql`update tallyhouse.documents set status = 'failed', error = 'busy' where ws = ${ws} and id = ${id}`;
      return Response.json({ id, busy: true, retryAfter: e.retryAfterSeconds }, { status: 429 });
    }
    return Response.json({ id, error: "We couldn't read this document. Try a clearer copy." }, { status: 422 });
  }
}
