"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sql } from "@ai/core/db";
import { BusyError } from "@ai/core/gemini";
import { spend } from "@ai/core/limit";
import { role, ws } from "./session";
import { indexDocument, type Section } from "./ingest";

const TEAM_DOC = "team-answers";
const Answer = z.object({ question: z.string().trim().min(3).max(300), answer: z.string().trim().min(10, "Write at least a sentence").max(2000), audience: z.enum(["tenant", "owner", "all"]) });

/**
 * Turns a refused question into knowledge: the manager's answer becomes a section of the "Team answers" document,
 * gets embedded, and the assistant can cite it from then on.
 */
export async function answerGap(questionId: number, _: unknown, form: FormData) {
  if ((await role()) !== "manager") return { error: "Only staff can add answers." };
  const p = Answer.safeParse({ question: form.get("question"), answer: form.get("answer"), audience: form.get("audience") });
  if (!p.success) return { error: p.error.issues[0].message };
  const w = await ws();
  try {
    await spend({ app: "larkspur", perVisitor: 15, windowMinutes: 10, perDay: 400 });
    await sql`insert into larkspur.documents (ws, id, title, audience, source, status) values (${w}, ${TEAM_DOC + "-" + p.data.audience}, ${p.data.audience === "owner" ? "Team answers for owners" : "Team answers"}, ${p.data.audience}, 'answer', 'indexing')
      on conflict (ws, id) do update set status = 'indexing', updated_at = now()`;
    const docId = `${TEAM_DOC}-${p.data.audience}`;
    const existing = await sql<Section[]>`select clause, heading, body from larkspur.chunks where ws = ${w} and doc_id = ${docId} order by ord`;
    const sections = [...existing, { clause: String(existing.length + 1), heading: p.data.question.replace(/\?*$/, "?"), body: p.data.answer }];
    await indexDocument(w, docId, p.data.audience === "owner" ? "Team answers for owners" : "Team answers", sections);
    await sql`update larkspur.questions set resolved_by_doc = ${docId} where ws = ${w} and id = ${questionId}`;
  } catch (e) {
    return { error: e instanceof BusyError ? "Busy right now. Try again in a minute." : "Couldn't save the answer. Try again." };
  }
  revalidatePath("/manage", "layout");
  return { ok: "Added. The assistant will use this answer from now on." };
}

export async function dismissGap(questionId: number) {
  await sql`update larkspur.questions set resolved_by_doc = 'dismissed' where ws = ${await ws()} and id = ${questionId}`;
  revalidatePath("/manage", "layout");
}

export async function deleteDocument(id: string) {
  if ((await role()) !== "manager") return;
  await sql`delete from larkspur.documents where ws = ${await ws()} and id = ${id}`;
  revalidatePath("/manage", "layout");
}

const Settings = z.object({ assistant_name: z.string().trim().min(2).max(40), widget_greeting: z.string().trim().min(5).max(200) });
export async function saveWidget(_: unknown, form: FormData) {
  const p = Settings.safeParse(Object.fromEntries(form));
  if (!p.success) return { error: "Name needs 2 to 40 characters and the greeting 5 to 200." };
  await sql`update larkspur.workspaces set assistant_name = ${p.data.assistant_name}, widget_greeting = ${p.data.widget_greeting} where id = ${await ws()}`;
  revalidatePath("/manage/widget");
  return { ok: "Saved." };
}
