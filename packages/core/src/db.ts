import postgres from "postgres";

// One pooled client per server instance. Supabase transaction pooler (port 6543) needs prepare:false.
const g = globalThis as unknown as { __sql?: postgres.Sql };
export const sql =
  g.__sql ??
  (g.__sql = postgres(process.env.DATABASE_URL || "postgres://postgres@127.0.0.1:5433/postgres", {
    prepare: false,
    max: 3,
    idle_timeout: 20,
    connect_timeout: 10,
    // Local Postgres has no TLS; Supabase requires it.
    ssl: process.env.DATABASE_URL?.includes("supabase") ? "require" : false,
  }));

/** pgvector literal for a JS number array. */
export const vec = (v: number[]) => `[${v.join(",")}]`;
