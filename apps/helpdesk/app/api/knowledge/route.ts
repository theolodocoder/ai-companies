import { sql } from "@ai/core/db";
import { BusyError } from "@ai/core/gemini";
import { spend } from "@ai/core/limit";
import { role, ws } from "@/lib/session";
import { IngestError, indexDocument, sectionize, slug, textFromFile } from "@/lib/ingest";

export const maxDuration = 60;
const MAX = 3 * 1024 * 1024;

/** Upload a policy document (PDF, Markdown or text). It's split into sections, embedded and searchable at once. */
export async function POST(req: Request) {
  if ((await role()) !== "manager") return Response.json({ error: "Only staff can upload documents." }, { status: 403 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const audience = String(form?.get("audience") ?? "tenant");
  if (!(file instanceof File)) return Response.json({ error: "Choose a file to upload." }, { status: 400 });
  if (file.size > MAX) return Response.json({ error: "Files can be up to 3 MB." }, { status: 413 });
  if (!["tenant", "owner", "all"].includes(audience)) return Response.json({ error: "Pick who can see this document." }, { status: 400 });
  const title = (String(form?.get("title") ?? "").trim() || file.name.replace(/\.[^.]+$/, "")).slice(0, 100);
  const w = await ws();
  const [{ n }] = await sql`select count(*)::int as n from larkspur.documents where ws = ${w} and source = 'upload'`;
  if (n >= 15) return Response.json({ error: "This sandbox holds 15 uploaded documents. Delete one first." }, { status: 409 });

  let text: string;
  try {
    text = await textFromFile(file.name, Buffer.from(await file.arrayBuffer()));
  } catch (e) {
    return Response.json({ error: e instanceof IngestError ? e.message : "Couldn't read this file. Try a different copy." }, { status: 415 });
  }
  const sections = sectionize(text);
  const id = `${slug(title)}-${Date.now().toString(36).slice(-4)}`;
  await sql`insert into larkspur.documents (ws, id, title, audience, source, filename, status) values (${w}, ${id}, ${title}, ${audience}, 'upload', ${file.name.slice(0, 120)}, 'indexing')`;
  try {
    await spend({ app: "larkspur", perVisitor: 15, windowMinutes: 10, perDay: 400, }, 2);
    await indexDocument(w, id, title, sections);
    return Response.json({ id, sections: sections.length });
  } catch (e) {
    if (e instanceof BusyError) {
      await sql`update larkspur.documents set status = 'failed', error = 'Busy, try again in a minute' where ws = ${w} and id = ${id}`;
      return Response.json({ error: "Busy right now. Try again in a minute." }, { status: 429 });
    }
    if (!(e instanceof IngestError)) console.error("indexing failed", e);
    return Response.json({ error: e instanceof IngestError ? e.message : "Indexing failed. Try again." }, { status: 422 });
  }
}
