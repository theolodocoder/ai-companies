import postgres from "postgres";

// One pooled client per server instance. Supabase transaction pooler (port 6543) needs prepare:false.
const g = globalThis as unknown as { __sql?: postgres.Sql };
export const sql =
  g.__sql ??
  (g.__sql = postgres(process.env.DATABASE_URL || "postgres://postgres@127.0.0.1:5433/postgres", {
    prepare: false,
    max: process.env.DATABASE_URL ? 3 : 1, // local PGlite multiplexer garbles concurrent connections
    idle_timeout: 20,
    connect_timeout: 10,
    // Local PGlite speaks plain TCP; Supabase requires TLS.
    ssl: process.env.DATABASE_URL?.includes("supabase") ? "require" : false,
  }));

/** pgvector literal for a JS number array. */
export const vec = (v: number[]) => `[${v.join(",")}]`;
