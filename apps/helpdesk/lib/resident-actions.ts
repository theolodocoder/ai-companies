"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sql } from "@ai/core/db";
import { ws } from "./session";

const Pay = z.object({ amount: z.coerce.number().min(1).max(20000), method: z.enum(["bank", "card"]) });

/** Records a test payment. Card payments add the 2.9% processing fee from the Rent Payment and Fees Policy, section 1. */
export async function payRent(_: unknown, form: FormData) {
  const p = Pay.safeParse({ amount: form.get("amount"), method: form.get("method") });
  if (!p.success) return { error: "Enter an amount between $1 and $20,000." };
  const w = await ws();
  const amount = Math.round(p.data.amount * 100) / 100;
  const fee = p.data.method === "card" ? Math.round(amount * 2.9) / 100 : 0;
  await sql.begin(async (tx) => {
    if (fee) await tx`insert into larkspur.ledger (ws, resident_id, on_date, kind, description, amount) values (${w}, 'R-MAYA', current_date, 'charge', 'Card processing fee (2.9%)', ${fee})`;
    await tx`insert into larkspur.ledger (ws, resident_id, on_date, kind, description, amount, method)
      values (${w}, 'R-MAYA', current_date, 'payment', 'Payment, thank you', ${-(amount + fee)}, ${p.data.method === "card" ? "Card, Visa 4417" : "Bank transfer, Chase 6620"})`;
  });
  revalidatePath("/resident", "layout");
  return { ok: `Payment of ${(amount + fee).toLocaleString("en-US", { style: "currency", currency: "USD" })} received.` };
}

export async function setAutopay(on: boolean) {
  await sql`update larkspur.leases set autopay = ${on} where ws = ${await ws()} and resident_id = 'R-MAYA'`;
  revalidatePath("/resident", "layout");
}
