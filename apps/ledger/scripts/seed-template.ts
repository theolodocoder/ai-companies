// Runs every sample through the real extraction once and stores the results as the starting data
// new visitors see. Usage: npm run seed -w ledger
import { readFileSync } from "node:fs";
import { sql } from "@ai/core/db";
import { processDocument, sniff } from "../lib/process.ts";
import { SAMPLES } from "../lib/samples.ts";

const TPL = "00000000-0000-0000-0000-000000000000";
await sql`delete from tallyhouse.documents where ws = ${TPL}`;
for (const [i, s] of SAMPLES.entries()) {
  const bytes = readFileSync(new URL(`../public/samples/${s.file}`, import.meta.url));
  const [{ id }] = await sql`insert into tallyhouse.documents (ws, filename, mime, size, bytes, uploaded_at)
    values (${TPL}, ${s.file}, ${sniff(bytes)}, ${bytes.length}, ${bytes}, now() - ${`${(SAMPLES.length - i) * 7} minutes`}::interval) returning id`;
  for (let attempt = 0; ; attempt++) {
    try { await processDocument(TPL, Number(id)); break; }
    catch (e) { if (attempt > 3) throw e; await new Promise((r) => setTimeout(r, 20000)); }
  }
  const [d] = await sql`select status, issues from tallyhouse.documents where id = ${id}`;
  console.log(s.file, d.status, d.issues.map((x: { message: string }) => x.message));
  await new Promise((r) => setTimeout(r, 6000));
}
await sql.end();
