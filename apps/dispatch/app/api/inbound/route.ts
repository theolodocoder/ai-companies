import { z } from "zod";
import { sql } from "@ai/core/db";
import { BusyError } from "@ai/core/gemini";
import { spend } from "@ai/core/limit";
import { isUuid } from "@ai/core/workspace";
import { receive } from "@/lib/inbound";

/**
 * Inbound email webhook. Point your email provider's inbound hook (Postmark, Mailgun, SendGrid, or a Gmail
 * forwarding script) here. Accepts simple JSON or Postmark's field names.
 *   POST /api/inbound?key=<workspace key>
 *   { "from": "...", "name": "...", "subject": "...", "text": "..." }
 */
const Body = z.object({ from: z.email().max(120), name: z.string().trim().max(80).optional(), subject: z.string().trim().min(1).max(140), text: z.string().trim().min(1).max(10000) });

export async function POST(req: Request) {
  const key = new URL(req.url).searchParams.get("key") ?? "";
  if (!isUuid(key)) return Response.json({ error: "Missing or invalid key" }, { status: 401 });
  const [w] = await sql`select 1 from kestrel.workspaces where id = ${key}`;
  if (!w) return Response.json({ error: "Unknown key" }, { status: 401 });
  const raw = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!raw) return Response.json({ error: "Send JSON" }, { status: 400 });
  const p = Body.safeParse({
    from: raw.from ?? (raw.FromFull as { Email?: string } | undefined)?.Email ?? raw.From,
    name: raw.name ?? (raw.FromFull as { Name?: string } | undefined)?.Name ?? raw.FromName,
    subject: raw.subject ?? raw.Subject,
    text: raw.text ?? raw.TextBody ?? raw["body-plain"],
  });
  if (!p.success) return Response.json({ error: "Need from, subject and text", issues: p.error.issues.map((i) => i.path.join(".")) }, { status: 422 });
  try {
    await spend({ app: `kestrel-inbound:${key}`, perVisitor: 60, windowMinutes: 10, perDay: 500 });
  } catch (e) {
    if (e instanceof BusyError) return Response.json({ error: "Too many emails, slow down" }, { status: 429 });
    throw e;
  }
  const id = await receive(key, { from_email: p.data.from, from_name: p.data.name || p.data.from.split("@")[0], subject: p.data.subject, body: p.data.text.slice(0, 3000), channel: "email" });
  return Response.json({ ok: true, conversation: id }, { status: 202 });
}
