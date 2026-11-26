import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { sql } from "./db.ts";
import { BusyError } from "./gemini.ts";

/** Stable, non-reversible visitor key from the client IP (Vercel sets x-forwarded-for). */
export async function visitorKey() {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") || h.get("x-real-ip") || "local").split(",")[0].trim();
  return createHash("sha256").update(`${ip}:${process.env.RATE_SALT || "ai-companies"}`).digest("hex").slice(0, 24);
}

type Rule = { app: string; perVisitor: number; windowMinutes: number; perDay: number };

/**
 * Protects the free model quota: a per-visitor window plus a per-app daily cap.
 * Throws BusyError, which every UI renders as "busy, try again".
 */
export async function spend(rule: Rule, cost = 1) {
  const v = await visitorKey();
  const [row] = await sql<{ visitor: number; app: number }[]>`
    select
      public.rl_hit(${`${rule.app}:${v}`}, ${rule.windowMinutes * 60}, ${cost}) as visitor,
      public.rl_hit(${`${rule.app}:day`}, 86400, ${cost}) as app`;
  if (row.visitor > rule.perVisitor) throw new BusyError(rule.windowMinutes * 60, "visitor limit");
  if (row.app > rule.perDay) throw new BusyError(3600, "daily limit");
}
