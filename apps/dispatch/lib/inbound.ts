import { after } from "next/server";
import { sql } from "@ai/core/db";
import { BusyError } from "@ai/core/gemini";
import { spend } from "@ai/core/limit";
import { runAgent } from "./agent";

export type Inbound = { from_email: string; from_name: string; subject: string; body: string; channel: "email" | "portal" };

/**
 * Files an incoming message: links the customer and any PRO or PO it mentions, threads replies onto the open
 * conversation with the same subject, and (when auto-draft is on) runs the agent after the response is sent.
 */
export async function receive(ws: string, m: Inbound) {
  const [cust] = await sql`select id from kestrel.customers where ws = ${ws} and lower(email) = lower(${m.from_email})`;
  let pro: string | null = null;
  if (cust) {
    const refs = [...`${m.subject} ${m.body}`.matchAll(/\b(KF-\d{5})\b|\bPO\s*#?\s*([\w-]{4,})/gi)].map((r) => (r[1] ?? r[2]).toUpperCase());
    for (const r of refs) {
      const [s] = await sql`select pro from kestrel.shipments where ws = ${ws} and customer_id = ${cust.id} and (upper(pro) = ${r} or upper(regexp_replace(coalesce(po,''), '^PO\\s*', '')) = ${r})`;
      if (s) { pro = s.pro; break; }
    }
  }
  const base = m.subject.replace(/^(re|fwd?):\s*/i, "").trim();
  const [existing] = await sql`select id from kestrel.conversations where ws = ${ws} and lower(from_email) = lower(${m.from_email}) and lower(subject) = lower(${base}) and status <> 'done' order by id desc limit 1`;
  let id: number;
  if (existing) {
    id = Number(existing.id);
    await sql`update kestrel.conversations set last_at = now(), status = 'open' where ws = ${ws} and id = ${id}`;
  } else {
    const [c] = await sql`insert into kestrel.conversations (ws, subject, from_name, from_email, customer_id, pro, channel) values (${ws}, ${base}, ${m.from_name}, ${m.from_email}, ${cust?.id ?? null}, ${pro}, ${m.channel}) returning id`;
    id = Number(c.id);
  }
  await sql`insert into kestrel.messages (ws, conversation_id, direction, author, body) values (${ws}, ${id}, 'in', ${m.from_name}, ${m.body})`;
  await sql`insert into kestrel.audit_log (ws, actor, kind, summary, conversation_id) values (${ws}, ${m.from_name}, 'received', ${`New ${m.channel === "portal" ? "portal request" : "email"}: "${base}"`}, ${id})`;

  const [w] = await sql`select auto_draft from kestrel.workspaces where id = ${ws}`;
  if (w?.auto_draft) {
    after(async () => {
      try {
        await spend({ app: "kestrel", perVisitor: 8, windowMinutes: 10, perDay: Number(process.env.DAILY_RUNS ?? 80) });
        await runAgent(ws, id, "auto");
      } catch (e) {
        if (!(e instanceof BusyError)) console.error("auto-draft failed", e);
        else await sql`insert into kestrel.audit_log (ws, actor, kind, summary, conversation_id) values (${ws}, 'System', 'run_busy', 'Auto-draft skipped, model busy. Run the agent by hand.', ${id})`;
      }
    });
  }
  return id;
}
