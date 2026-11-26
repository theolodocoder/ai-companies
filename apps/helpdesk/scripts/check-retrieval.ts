// Measures retrieval alone on the eval questions: is an expected clause among the sources the model sees?
// Compares query embedding modes and hybrid vs meaning-only search. Usage: node --env-file=../../.env.local scripts/check-retrieval.ts
import { readFileSync } from "node:fs";
import { sql, vec } from "@ai/core/db";
const T = "00000000-0000-0000-0000-000000000000";
const K = process.env.GEMINI_API_KEY!;
const cases = JSON.parse(readFileSync(new URL("../evals/cases.json", import.meta.url), "utf8")).filter((c: any) => c.expect !== "abstain");
async function emb(texts: string[], task: string) {
  const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:batchEmbedContents", { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": K },
    body: JSON.stringify({ requests: texts.map((t) => ({ model: "models/gemini-embedding-001", content: { parts: [{ text: t }] }, taskType: task, outputDimensionality: 768 })) }) });
  const j = await r.json();
  return j.embeddings.map((e: any) => { const n = Math.hypot(...e.values); return e.values.map((x: number) => x / n); });
}
for (const task of ["RETRIEVAL_QUERY", "QUESTION_ANSWERING"]) {
  const vs = await emb(cases.map((c: any) => c.q), task);
  let hyb = 0, sem = 0, sem8 = 0;
  for (const [i, c] of cases.entries()) {
    const h = (await sql`select id from larkspur.search(${T}::uuid, ${vec(vs[i])}::vector, ${c.q}, ${c.audience}, 8)`).map((r) => r.id);
    const s = (await sql`select c.id from larkspur.chunks c join larkspur.documents d on d.ws = c.ws and d.id = c.doc_id where c.ws = ${T} and d.audience in ('all', ${c.audience}) order by c.embedding <=> ${vec(vs[i])}::vector limit 8`).map((r) => r.id);
    if (h.some((x: string) => c.expect.includes(x))) hyb++;
    if (s.slice(0, 6).some((x: string) => c.expect.includes(x))) sem++;
    if (s.some((x: string) => c.expect.includes(x))) sem8++;
  }
  console.log(task.padEnd(20), "hybrid@8", hyb, "semantic@6", sem, "semantic@8", sem8, "of", cases.length);
}
await sql.end();
