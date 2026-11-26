import { z } from "zod";
import { sql } from "@ai/core/db";
import { BusyError } from "@ai/core/gemini";
import { spend } from "@ai/core/limit";
import { answerQuestion } from "@/lib/answer";

export const maxDuration = 60;

const Body = z.object({ question: z.string().trim().min(3).max(500), audience: z.enum(["tenant", "owner"]) });

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Ask a question between 3 and 500 characters." }, { status: 400 });
  const { question, audience } = parsed.data;
  try {
    await spend({ app: "larkspur", perVisitor: 12, windowMinutes: 10, perDay: 400 });
    const result = await answerQuestion(question, audience);
    await sql`insert into larkspur.questions (audience, question, abstained, cited)
      values (${audience}, ${question}, ${result.status === "abstained"}, ${result.citations.map((c) => c.id)})`;
    return Response.json(result);
  } catch (e) {
    if (e instanceof BusyError) return Response.json({ busy: true, retryAfter: e.retryAfterSeconds }, { status: 429 });
    console.error("ask failed", e);
    return Response.json({ error: "Something went wrong on our side. Please try again." }, { status: 500 });
  }
}
