import { z } from "zod";
import { sql } from "@ai/core/db";
import { BusyError } from "@ai/core/gemini";
import { spend } from "@ai/core/limit";
import { workspaceId } from "@ai/core/workspace";
import { runAgent } from "@/lib/agent";

export const maxDuration = 60;

const Body = z.object({ emailId: z.string().regex(/^E-\d{3}$/) });

/** Streams the run as NDJSON: one {step} line per tool call, then {done} or {busy} or {error}. */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Unknown email" }, { status: 400 });
  const ws = await workspaceId();
  await sql`select kestrel.ensure_workspace(${ws})`;
  try {
    await spend({ app: "kestrel", perVisitor: 6, windowMinutes: 10, perDay: Number(process.env.DAILY_RUNS ?? 60) });
  } catch (e) {
    if (e instanceof BusyError) return Response.json({ busy: true, retryAfter: e.retryAfterSeconds }, { status: 429 });
    throw e;
  }
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctl) {
      const send = (o: unknown) => ctl.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      try {
        await runAgent(ws, parsed.data.emailId, (step) => send({ step }));
        send({ done: true });
      } catch (e) {
        if (e instanceof BusyError) send({ busy: true, retryAfter: e.retryAfterSeconds });
        else {
          console.error("run failed", e);
          send({ error: "The agent hit an error. Try running it again." });
        }
      }
      ctl.close();
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store" } });
}
