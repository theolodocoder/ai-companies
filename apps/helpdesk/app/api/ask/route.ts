import { handleAsk, AskBody } from "@/lib/ask";
import { PERSONA, role, ws } from "@/lib/session";

export const maxDuration = 60;

export async function POST(req: Request) {
  const p = AskBody.safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ error: "Ask a question between 3 and 500 characters." }, { status: 400 });
  const r = await role();
  return handleAsk(await ws(), p.data.question, r === "owner" ? "owner" : "tenant", PERSONA[r].id, "portal");
}
