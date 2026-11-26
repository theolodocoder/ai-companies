// Runs evals/cases.json through the real pipeline (retrieval + model + grounding check) and writes evals/RESULTS.md.
// Usage: npm run eval -w helpdesk   (about 40 model calls, throttled for the free tier)
import { readFileSync, writeFileSync } from "node:fs";
import { sql } from "@ai/core/db";
import { BusyError, EMBED_MODEL } from "@ai/core/gemini";
import { answerQuestion, type Answer, type Audience } from "../lib/answer.ts";

type Case = { q: string; audience: Audience; expect: string[] | "abstain"; acceptAbstain?: boolean; note?: string };
const cases: Case[] = JSON.parse(readFileSync(new URL("../evals/cases.json", import.meta.url), "utf8"));
const gap = Number(process.env.EVAL_GAP_MS ?? 7000);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function run(c: Case): Promise<Answer> {
  for (let i = 0; ; i++) {
    try {
      return await answerQuestion("00000000-0000-0000-0000-000000000000", c.q, c.audience);
    } catch (e) {
      if (!(e instanceof BusyError) || i >= 4) throw e;
      await sleep((e.retryAfterSeconds + 2) * 1000);
    }
  }
}

const rows: { c: Case; a: Answer; pass: boolean; why: string; retrievalHit: boolean | null; citePrecision: number | null }[] = [];
for (const c of cases) {
  const a = await run(c);
  let pass: boolean, why: string, retrievalHit: boolean | null = null, citePrecision: number | null = null;
  if (c.expect === "abstain") {
    pass = a.status === "abstained";
    why = pass ? "refused" : `answered: ${a.answer.slice(0, 80)}`;
  } else {
    const exp = c.expect;
    retrievalHit = a.retrieved.some((id) => exp.includes(id));
    if (a.status === "abstained") {
      pass = !!c.acceptAbstain;
      why = `abstained (${a.reason})`;
    } else {
      const ok = a.citations.filter((x) => exp.includes(x.id)).length;
      citePrecision = ok / a.citations.length;
      pass = ok > 0;
      why = `cited ${a.citations.map((x) => x.id).join(", ")}`;
    }
  }
  rows.push({ c, a, pass, why, retrievalHit, citePrecision });
  console.log(`${pass ? "PASS" : "FAIL"}  ${c.q}  -> ${why}`);
  await sleep(gap);
}

const answerable = rows.filter((r) => r.c.expect !== "abstain");
const refusals = rows.filter((r) => r.c.expect === "abstain");
const pct = (n: number, d: number) => `${n}/${d} (${Math.round((100 * n) / d)}%)`;
const cp = answerable.filter((r) => r.citePrecision !== null);
const summary = {
  date: new Date().toISOString().slice(0, 10),
  model: [...new Set(rows.map((r) => r.a.model).filter(Boolean))].join(" and ") || "none (every answer refused before the model)",
  embeddings: EMBED_MODEL,
  overall: pct(rows.filter((r) => r.pass).length, rows.length),
  answeredWithCorrectClause: pct(answerable.filter((r) => r.pass).length, answerable.length),
  refusedWhenNotInDocs: pct(refusals.filter((r) => r.pass).length, refusals.length),
  retrievalRecallAt8: pct(answerable.filter((r) => r.retrievalHit).length, answerable.length),
  citationPrecision: cp.length ? `${Math.round((100 * cp.reduce((s, r) => s + (r.citePrecision ?? 0), 0)) / cp.length)}%` : "n/a",
};
console.log(summary);

const md = [
  `# Help desk eval results`,
  ``,
  `Run on ${summary.date} with \`${summary.model}\` (answers) and \`${summary.embeddings}\` (retrieval), ${rows.length} questions in \`evals/cases.json\`.`,
  ``,
  `| Metric | Result |`,
  `| --- | --- |`,
  `| Overall pass rate | ${summary.overall} |`,
  `| Answered and cited a correct clause | ${summary.answeredWithCorrectClause} |`,
  `| Refused when the answer isn't in the documents | ${summary.refusedWhenNotInDocs} |`,
  `| Correct clause in the top 8 retrieved | ${summary.retrievalRecallAt8} |`,
  `| Citations that point to an expected clause | ${summary.citationPrecision} |`,
  ``,
  `| | Question | As | Expected | Got |`,
  `| --- | --- | --- | --- | --- |`,
  ...rows.map((r) => `| ${r.pass ? "pass" : "**fail**"} | ${r.c.q.replace(/\|/g, "/")} | ${r.c.audience} | ${r.c.expect === "abstain" ? "refuse" : r.c.expect.join(", ")} | ${r.why.replace(/\|/g, "/")} |`),
  ``,
].join("\n");
writeFileSync(new URL("../evals/RESULTS.md", import.meta.url), md);
writeFileSync(
  new URL("../evals/results.json", import.meta.url),
  JSON.stringify({ ...summary, cases: rows.map((r) => ({ q: r.c.q, audience: r.c.audience, expect: r.c.expect, pass: r.pass, got: r.why })) }, null, 2) + "\n",
);
await sql.end();
