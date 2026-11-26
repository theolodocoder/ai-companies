import { sql } from "@ai/core/db";
import { workspaceId } from "@ai/core/workspace";
import { Console, type Data } from "./console";

export const dynamic = "force-dynamic";

export default async function Page() {
  const ws = await workspaceId();
  await sql`select kestrel.ensure_workspace(${ws})`;
  const [emails, shipments, runs, actions, sent, audit, customers] = await Promise.all([
    sql`select id, from_name, from_email, subject, body, received_at, status from kestrel.emails where ws = ${ws} order by received_at desc`,
    sql`select s.*, c.company from kestrel.shipments s join kestrel.customers c on c.ws = s.ws and c.id = s.customer_id where s.ws = ${ws} order by s.eta`,
    sql`select distinct on (email_id) id, email_id, status, steps, started_at from kestrel.runs where ws = ${ws} order by email_id, id desc`,
    sql`select id, run_id, email_id, kind, payload, reason, status, decided_at, decided_by from kestrel.actions where ws = ${ws} order by id`,
    sql`select email_id, to_email, subject, body, sent_at from kestrel.sent where ws = ${ws} order by id`,
    sql`select id, at, actor, kind, summary, data, email_id from kestrel.audit_log where ws = ${ws} order by id desc limit 300`,
    sql`select email from kestrel.customers where ws = ${ws}`,
  ]);
  const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);
  const data: Data = {
    emails: emails.map((e) => ({ ...e, received_at: iso(e.received_at)!, known: customers.some((c) => c.email === e.from_email) })) as unknown as Data["emails"],
    shipments: shipments.map((s) => ({ ...s, eta: iso(s.eta)!, pickup_at: iso(s.pickup_at)!, updated_at: iso(s.updated_at)! })) as unknown as Data["shipments"],
    runs: runs.map((r) => ({ ...r, id: Number(r.id), started_at: iso(r.started_at)! })) as unknown as Data["runs"],
    actions: actions.map((a) => ({ ...a, id: Number(a.id), run_id: Number(a.run_id), decided_at: iso(a.decided_at) })) as unknown as Data["actions"],
    sent: sent.map((s) => ({ ...s, sent_at: iso(s.sent_at)! })) as unknown as Data["sent"],
    audit: audit.map((a) => ({ ...a, id: Number(a.id), at: iso(a.at)! })) as unknown as unknown as Data["audit"],
  };
  return <Console data={data} />;
}
