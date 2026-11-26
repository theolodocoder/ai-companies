import { after } from "next/server";
import { z } from "zod";
import { sql } from "@ai/core/db";
import { spend } from "@ai/core/limit";
import { isUuid } from "@ai/core/workspace";
import { addDocument, FileError } from "@/lib/files";
import { processDocument } from "@/lib/process";

export const maxDuration = 60;

/**
 * Inbound email webhook: clients forward bills to their address and each attachment becomes a document.
 * Works with Postmark's inbound JSON (Attachments[].Content is base64) or the simple shape below.
 *   POST /api/inbound?key=<workspace key>&client=GFD
 *   { "from": "ap@client.example", "attachments": [{ "name": "invoice.pdf", "content": "<base64>" }] }
 */
const Att = z.object({ name: z.string().max(200), content: z.string().max(6_000_000) });

export async function POST(req: Request) {
  const u = new URL(req.url);
  const key = u.searchParams.get("key") ?? "";
  const client = u.searchParams.get("client") ?? "";
  if (!isUuid(key)) return Response.json({ error: "Missing or invalid key" }, { status: 401 });
  const [c] = await sql`select 1 from tallyhouse.clients where ws = ${key} and id = ${client}`;
  if (!c) return Response.json({ error: "Unknown key or client" }, { status: 401 });
  const raw = (await req.json().catch(() => null)) as Record<string, any> | null;
  if (!raw) return Response.json({ error: "Send JSON" }, { status: 400 });
  const from = String(raw.from ?? raw.FromFull?.Email ?? raw.From ?? "email").slice(0, 120);
  const atts = z.array(Att).max(10).safeParse((raw.attachments ?? raw.Attachments ?? []).map((a: any) => ({ name: a.name ?? a.Name, content: a.content ?? a.Content })));
  if (!atts.success || !atts.data.length) return Response.json({ error: "No attachments found" }, { status: 422 });
  try {
    await spend({ app: `tallyhouse-inbound:${key}`, perVisitor: 40, windowMinutes: 10, perDay: 300 });
  } catch {
    return Response.json({ error: "Too many emails, slow down" }, { status: 429 });
  }
  const ids: number[] = [];
  const skipped: string[] = [];
  for (const a of atts.data) {
    try {
      ids.push(await addDocument(key, client, a.name, Buffer.from(a.content, "base64"), "email", from));
    } catch (e) {
      skipped.push(`${a.name}: ${e instanceof FileError ? e.message : "could not be saved"}`);
    }
  }
  // Read them after replying, so the email provider isn't kept waiting.
  after(async () => {
    for (const id of ids) {
      try {
        await spend({ app: "tallyhouse", perVisitor: 50, windowMinutes: 10, perDay: Number(process.env.DAILY_EXTRACTIONS ?? 150) });
        await processDocument(key, id);
      } catch {
        await sql`update tallyhouse.documents set status = 'failed', error = coalesce(error, 'busy') where ws = ${key} and id = ${id} and status in ('queued', 'processing')`;
      }
    }
  });
  return Response.json({ ok: true, documents: ids, skipped }, { status: 202 });
}
