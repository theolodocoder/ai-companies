import { z } from "zod";
import { sql } from "@ai/core/db";
import { BusyError } from "@ai/core/gemini";
import { spend } from "@ai/core/limit";
import { answerQuestion, type Audience } from "./answer";

export const AskBody = z.object({ question: z.string().trim().min(3).max(500) });

/** Shared by the portal and the website widget: rate limit, answer, log the conversation for managers. */
export async function handleAsk(ws: string, question: string, audience: Audience, personId: string | null, channel: "portal" | "widget") {
  try {
    await spend({ app: "larkspur", perVisitor: 15, windowMinutes: 10, perDay: Number(process.env.DAILY_QUESTIONS ?? 400) });
    const a = await answerQuestion(ws, question, audience);
    const [row] = await sql`insert into larkspur.questions (ws, person_id, audience, channel, question, status, answer, citations, route, reason)
      values (${ws}, ${personId}, ${audience}, ${channel}, ${question}, ${a.status}, ${a.answer},
        ${sql.json(a.citations.map(({ id, doc_id, doc_title, clause, quote }) => ({ id, doc_id, doc_title, clause, quote })))}, ${a.route}, ${a.reason ?? null})
      returning id`;
    return Response.json({ ...a, id: Number(row.id) });
  } catch (e) {
    if (e instanceof BusyError) return Response.json({ busy: true, retryAfter: e.retryAfterSeconds }, { status: 429 });
    console.error("ask failed", e);
    return Response.json({ error: "Something went wrong on our side. Please try again." }, { status: 500 });
  }
}
