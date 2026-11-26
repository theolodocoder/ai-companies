// Runs the ops agent on sample emails in a throwaway workspace and prints each step and the proposals.
// Usage: node --env-file=../../.env.local scripts/try-agent.ts "Where is PO 77120?" ["Quote: 12 pallets Dallas to Denver" ...]
import { sql } from "@ai/core/db";
import { runAgent } from "../lib/agent.ts";

const ws = "88888888-8888-4888-8888-888888888888";
await sql`delete from kestrel.workspaces where id = ${ws}`;
await sql`select kestrel.ensure_workspace(${ws})`;
for (const subject of process.argv.slice(2)) {
  const [c] = await sql`select id from kestrel.conversations where ws = ${ws} and subject = ${subject}`;
  console.log(`\n=== ${subject}`);
  const t0 = Date.now();
  await runAgent(ws, Number(c.id), "manual", (s) => {
    if (s.type === "tool") console.log(`  ${s.name}(${JSON.stringify(s.args)}) -> ${JSON.stringify(s.result).slice(0, 140)}`);
    else if (s.type === "proposed") console.log(`  PROPOSED ${s.kind}: ${s.summary}`);
    else console.log(`  NOTE ${s.text}`);
  });
  const [run] = await sql`select model, ms from kestrel.runs where ws = ${ws} and conversation_id = ${c.id} order by id desc limit 1`;
  const acts = await sql`select kind, payload from kestrel.actions where ws = ${ws} and conversation_id = ${c.id} and status = 'pending'`;
  for (const a of acts) console.log(`  --- ${a.kind}\n${a.kind === "send_reply" ? a.payload.body : JSON.stringify(a.payload)}`);
  console.log(`  (${run.model}, ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}
await sql`delete from kestrel.workspaces where id = ${ws}`;
await sql.end();
