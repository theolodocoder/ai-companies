import { sql } from "@ai/core/db";

export async function residentSummary(ws: string, id: string) {
  const [[bal], charges, [lease], payments, requests] = await Promise.all([
    sql`select coalesce(sum(amount), 0)::float as balance from larkspur.ledger where ws = ${ws} and resident_id = ${id}`,
    sql`select description, amount::float from larkspur.ledger where ws = ${ws} and resident_id = ${id} and kind = 'charge' and on_date = (select max(on_date) from larkspur.ledger where ws = ${ws} and resident_id = ${id} and description like 'Rent,%') order by id`,
    sql`select l.*, u.label, u.beds, u.baths, u.sqft, p.name as property, pe.pet
        from larkspur.leases l join larkspur.units u on u.ws = l.ws and u.id = l.unit_id
        join larkspur.properties p on p.ws = u.ws and p.id = u.property_id
        join larkspur.people pe on pe.ws = l.ws and pe.id = l.resident_id
        where l.ws = ${ws} and l.resident_id = ${id}`,
    sql`select on_date, description, amount::float, method from larkspur.ledger where ws = ${ws} and resident_id = ${id} and kind = 'payment' order by on_date desc, id desc limit 5`,
    sql`select number, title, status, urgency, category, created_at, visit_window from larkspur.maintenance where ws = ${ws} and resident_id = ${id} order by created_at desc`,
  ]);
  return { balance: bal.balance as number, charges, lease, payments, requests };
}

/** Rent is due on the 1st with a grace period to the 5th (Rent Payment and Fees Policy, section 2). */
export function dueDate() {
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  if (now.getUTCDate() > 5) d.setUTCMonth(d.getUTCMonth() + 1);
  return d;
}
