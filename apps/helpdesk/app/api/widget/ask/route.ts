import { z } from "zod";
import { sql } from "@ai/core/db";
import { isUuid } from "@ai/core/workspace";
import { handleAsk } from "@/lib/ask";

export const maxDuration = 60;
const Body = z.object({ question: z.string().trim().min(3).max(500), key: z.string().refine(isUuid) });

/** Public endpoint for the embeddable website widget. The key is the workspace id shown on the Website widget page. */
export async function POST(req: Request) {
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ error: "Ask a question between 3 and 500 characters." }, { status: 400 });
  const [w] = await sql`select 1 from larkspur.workspaces where id = ${p.data.key}`;
  if (!w) return Response.json({ error: "This widget isn't set up. Check the key in the embed code." }, { status: 404 });
  return handleAsk(p.data.key, p.data.question, "tenant", null, "widget");
}
