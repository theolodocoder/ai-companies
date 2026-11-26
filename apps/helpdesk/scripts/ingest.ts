// Chunks the corpus by clause, embeds each clause with Gemini, and upserts into pgvector.
// Usage: npm run ingest -w helpdesk
import { sql, vec } from "@ai/core/db";
import { embed } from "@ai/core/gemini";
import { loadCorpus } from "../lib/corpus.ts";

const clauses = loadCorpus(new URL("../corpus", import.meta.url).pathname);
const vectors = await embed(clauses.map((c) => `${c.doc_title}\n${c.heading}\n${c.body}`), "RETRIEVAL_DOCUMENT");
await sql.begin(async (tx) => {
  await tx`delete from larkspur.chunks`;
  for (const [i, c] of clauses.entries()) {
    await tx`insert into larkspur.chunks (id, doc_id, doc_title, clause, heading, body, audience, embedding)
      values (${c.id}, ${c.doc_id}, ${c.doc_title}, ${c.clause}, ${c.heading}, ${c.body}, ${c.audience}, ${vec(vectors[i])}::vector)`;
  }
});
console.log(`ingested ${clauses.length} clauses from ${new Set(clauses.map((c) => c.doc_id)).size} documents`);
await sql.end();
