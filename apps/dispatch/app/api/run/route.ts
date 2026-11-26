import { z } from "zod";
import { BusyError } from "@ai/core/gemini";
import { spend } from "@ai/core/limit";
import { runAgent } from "@/lib/agent";
import { role, ws } from "@/lib/session";

export const maxDuration = 60;
const Body = z.object({ conversationId: z.number().int().positive() });

/** Streams a manual agent run as NDJSON: one {step} line per tool call, then {done}, {busy} or {error}. */
export async function POST(req: Request) {
  if ((await role()) !== "ops") return Response.json({ error: "Only ops staff can run the agent." }, { status: 403 });
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ error: "Unknown conversation" }, { status: 400 });
  const w = await ws();
  try {
    await spend({ app: "kestrel", perVisitor: 8, windowMinutes: 10, perDay: Number(process.env.DAILY_RUNS ?? 80) });
  } catch (e) {
    if (e instanceof BusyError) return Response.json({ busy: true, retryAfter: e.retryAfterSeconds }, { status: 429 });
    throw e;
  }
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctl) {
      const send = (o: unknown) => ctl.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      try {
        await runAgent(w, p.data.conversationId, "manual", (step) => send({ step }));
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
