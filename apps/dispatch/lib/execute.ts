import type { Sql } from "postgres";

export type ActionKind = "send_reply" | "update_shipment" | "open_claim" | "send_quote";
export const OPERATOR = "Jordan Kim";

type Action = { id: number | string; kind: ActionKind; payload: any; run_id: number | string; conversation_id: number | string };

/**
 * Carries out an approved (or auto-approved) action inside the caller's transaction, and logs it with before and after.
 * `who` is the person approving, or "auto" when the workspace lets this kind of action run without approval.
 */
export async function executeAction(tx: Sql, ws: string, a: Action, who: string, edit?: { body: string }) {
  const auto = who === "auto";
  const actor = auto ? "Agent (auto-approved)" : who;
  const convId = a.conversation_id;
  const log = (kind: string, summary: string, data: unknown) =>
    tx`insert into kestrel.audit_log (ws, actor, kind, summary, data, run_id, conversation_id) values (${ws}, ${actor}, ${kind}, ${summary}, ${tx.json(data as never)}, ${a.run_id}, ${convId})`;
  const edited = !!edit && edit.body !== a.payload.body;
  await tx`update kestrel.actions set status = ${auto ? "auto" : "approved"}, decided_at = now(), decided_by = ${actor}, edited = ${edited} where ws = ${ws} and id = ${a.id}`;

  if (a.kind === "send_reply") {
    const body = edit?.body ?? a.payload.body;
    await tx`insert into kestrel.messages (ws, conversation_id, direction, author, body) values (${ws}, ${convId}, 'out', ${auto ? "Kestrel Ops (auto)" : who}, ${body})`;
    await tx`update kestrel.conversations set last_at = now(), assigned_to = coalesce(assigned_to, ${auto ? null : who}) where ws = ${ws} and id = ${convId}`;
    await log("sent", `Sent reply to ${a.payload.to}${edited ? " (edited)" : ""}`, { to: a.payload.to, body });
  } else if (a.kind === "update_shipment") {
    const { pro, changes } = a.payload as { pro: string; changes: Record<string, { from: string | null; to: string }> };
    const [before] = await tx`select delivery_window, delivery_contact, notes from kestrel.shipments where ws = ${ws} and pro = ${pro} for update`;
    const note = changes.note?.to ?? null;
    await tx`update kestrel.shipments set
        delivery_window = coalesce(${changes.delivery_window?.to ?? null}, delivery_window),
        delivery_contact = coalesce(${changes.delivery_contact?.to ?? null}, delivery_contact),
        notes = case when ${note}::text is null then notes when notes = '' then ${note} else notes || ${"\n"} || ${note} end,
        updated_at = now()
      where ws = ${ws} and pro = ${pro}`;
    if (changes.delivery_window)
      await tx`insert into kestrel.events (ws, pro, at, location, kind, detail) values (${ws}, ${pro}, now(), 'Kestrel ops', 'note', ${`Delivery appointment moved to ${changes.delivery_window.to}`})`;
    await log("updated", `Updated ${pro}: ${Object.keys(changes).join(", ").replace(/_/g, " ")}`, { pro, before, changes });
  } else if (a.kind === "open_claim") {
    const p = a.payload;
    const [{ n }] = await tx`select coalesce(max(number), 3100) + 1 as n from kestrel.claims where ws = ${ws}`;
    await tx`insert into kestrel.claims (ws, number, pro, customer_id, kind, description, amount) values (${ws}, ${n}, ${p.pro}, ${p.customer_id}, ${p.kind}, ${p.description}, ${p.amount})`;
    await log("claim_opened", `Opened claim ${n} on ${p.pro}`, p);
  } else if (a.kind === "send_quote") {
    const p = a.payload;
    const [{ n }] = await tx`select coalesce(max(number), 7000) + 1 as n from kestrel.quotes where ws = ${ws}`;
    await tx`insert into kestrel.quotes (ws, number, customer_id, company, contact_email, origin, destination, mode, pallets, weight_lb, pickup_date, accessorials, miles, linehaul, fuel, extras, total, status)
      values (${ws}, ${n}, ${p.customer_id}, ${p.company}, ${p.contact_email}, ${p.origin}, ${p.destination}, ${p.mode}, ${p.pallets}, ${p.weight_lb}, ${p.pickup_date}, ${p.accessorials}, ${p.miles}, ${p.linehaul}, ${p.fuel}, ${p.extras}, ${p.total}, 'sent')`;
    await log("quote_sent", `Quote ${n}: ${p.origin} to ${p.destination}, $${Number(p.total).toFixed(2)}`, p);
  }

  const [{ pending, replied }] = await tx`select count(*) filter (where status = 'pending')::int as pending,
      count(*) filter (where kind = 'send_reply' and status in ('approved', 'auto'))::int as replied
    from kestrel.actions where ws = ${ws} and conversation_id = ${convId} and run_id = ${a.run_id}`;
  await tx`update kestrel.conversations set status = ${pending ? "needs_approval" : replied ? "done" : "open"} where ws = ${ws} and id = ${convId}`;
}
