import { sql } from "@ai/core/db";

/**
 * Matches bank and card transactions to approved documents: same amount to the cent, posted between 3 days before
 * and 14 days after the document date, closest date first. A match closes any open receipt request for that transaction.
 */
export async function matchTransactions(ws: string, client: string) {
  const matched = await sql`
    with candidates as (
      select t.id as tx, d.id as doc,
             row_number() over (partition by t.id order by abs(t.posted - (d.data->>'invoice_date')::date), d.id) as rn_t,
             row_number() over (partition by d.id order by abs(t.posted - (d.data->>'invoice_date')::date), t.id) as rn_d
      from tallyhouse.transactions t
      join tallyhouse.documents d on d.ws = t.ws and d.client_id = t.client_id
      where t.ws = ${ws} and t.client_id = ${client} and t.status in ('unmatched', 'requested')
        and d.status in ('approved', 'exported') and d.duplicate_of is null
        and coalesce(d.data->>'currency', 'USD') = 'USD'
        and not exists (select 1 from tallyhouse.transactions x where x.ws = d.ws and x.document_id = d.id)
        and (d.data->>'total') is not null and abs((d.data->>'total')::numeric - t.amount) < 0.01
        and (d.data->>'invoice_date') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        and t.posted between (d.data->>'invoice_date')::date - 3 and (d.data->>'invoice_date')::date + 14
    )
    update tallyhouse.transactions t set document_id = c.doc, status = 'matched'
    from candidates c where c.rn_t = 1 and c.rn_d = 1 and t.ws = ${ws} and t.id = c.tx
    returning t.id, t.description, c.doc`;
  for (const m of matched) {
    await sql`update tallyhouse.receipt_requests set status = 'done', done_at = now() where ws = ${ws} and transaction_id = ${m.id} and status = 'open'`;
    await sql`insert into tallyhouse.audit_log (ws, actor, kind, summary, client_id, document_id) values (${ws}, 'Auto-match', 'matched', ${`Matched "${m.description}" to document ${m.doc}`}, ${client}, ${m.doc})`;
  }
  return matched.length;
}
