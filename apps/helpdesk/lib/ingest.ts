import { sql, vec } from "@ai/core/db";
import { embed } from "@ai/core/gemini";

export type Section = { clause: string; heading: string; body: string };

/** A problem with the file itself, safe to show to the person who uploaded it. */
export class IngestError extends Error {}

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * Splits a document into citable sections.
 * Markdown with "## 1.2 Heading" (or plain "## Heading") headings keeps those sections.
 * Anything else (PDF text, plain text) is split on paragraphs into sections of about 900 characters.
 */
export function sectionize(text: string): Section[] {
  const body = text.replace(/^---\n[\s\S]*?\n---\n/, "").replace(/\r/g, "");
  if (/^#{1,3} /m.test(body)) {
    const out: Section[] = [];
    let n = 0;
    for (const part of body.split(/^#{1,3} /m).filter((p) => p.trim())) {
      const [head, ...rest] = part.split("\n");
      const text = clean(rest.join(" "));
      if (!text) continue;
      n++;
      const m = head.match(/^([\d.]+)\s+(.+)$/);
      out.push({ clause: m ? m[1] : String(n), heading: clean(m ? m[2] : head), body: text });
    }
    if (out.length) return out;
  }
  const paras = body.split(/\n\s*\n/).map(clean).filter((p) => p.length > 1);
  const out: Section[] = [];
  let buf = "";
  for (const p of paras) {
    if (buf && buf.length + p.length > 900) {
      out.push({ clause: String(out.length + 1), heading: headingOf(buf), body: buf });
      buf = "";
    }
    buf = buf ? `${buf} ${p}` : p;
  }
  if (buf) out.push({ clause: String(out.length + 1), heading: headingOf(buf), body: buf });
  return out;
}

function headingOf(s: string) {
  const first = s.split(/(?<=[.:?!])\s/)[0];
  return first.length <= 80 ? first.replace(/[.:]$/, "") : `${first.slice(0, 77).replace(/\s\S*$/, "")}...`;
}

export async function textFromFile(name: string, bytes: Buffer) {
  if (bytes.subarray(0, 4).toString("latin1") === "%PDF") {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    const { text } = await extractText(pdf, { mergePages: false });
    return (text as string[]).join("\n\n");
  }
  if (/\.(md|markdown|txt)$/i.test(name)) return bytes.toString("utf8");
  throw new IngestError("Upload a PDF, Markdown or plain text file.");
}

export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "doc";

/** Embeds every section and replaces the document's chunks. Marks the document ready or failed. */
export async function indexDocument(ws: string, docId: string, title: string, sections: Section[], withEmbeddings = true) {
  try {
    if (!sections.length) throw new IngestError("No readable text found in this file. Scanned PDFs need OCR first.");
    if (sections.length > 120) throw new IngestError("This document is too long for the sandbox (120 sections max).");
    const vectors = withEmbeddings ? await embed(sections.map((s) => `${title}\n${s.heading}\n${s.body}`), "RETRIEVAL_DOCUMENT") : [];
    await sql.begin(async (tx) => {
      await tx`delete from larkspur.chunks where ws = ${ws} and doc_id = ${docId}`;
      for (const [i, s] of sections.entries()) {
        await tx`insert into larkspur.chunks (ws, id, doc_id, clause, heading, body, ord, embedding)
          values (${ws}, ${`${docId}-${s.clause}`}, ${docId}, ${s.clause}, ${s.heading}, ${s.body}, ${i}, ${vectors[i] ? vec(vectors[i]) : null}::vector)
          on conflict (ws, id) do update set heading = excluded.heading, body = excluded.body, ord = excluded.ord, embedding = excluded.embedding`;
      }
      await tx`update larkspur.documents set status = 'ready', error = null, updated_at = now() where ws = ${ws} and id = ${docId}`;
    });
  } catch (e) {
    await sql`update larkspur.documents set status = 'failed', error = ${e instanceof IngestError ? e.message : "Indexing failed. Try again."}, updated_at = now() where ws = ${ws} and id = ${docId}`;
    throw e;
  }
}
