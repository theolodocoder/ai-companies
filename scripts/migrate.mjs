// Applies db/*.sql in order, once each. Usage: npm run db:migrate
import { readdir, readFile } from "node:fs/promises";
import postgres from "postgres";

const url = process.env.DATABASE_URL || "postgres://postgres@127.0.0.1:5433/postgres";
const sql = postgres(url, { prepare: false, max: 1, ssl: url.includes("supabase") ? "require" : false, onnotice: () => {} });
const dir = new URL("../db/", import.meta.url);
await sql`create table if not exists public._migrations (name text primary key, applied_at timestamptz default now())`;
const done = new Set((await sql`select name from public._migrations`).map((r) => r.name));
for (const f of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
  if (done.has(f)) continue;
  await sql.begin(async (tx) => {
    await tx.unsafe(await readFile(new URL(f, dir), "utf8"));
    await tx`insert into public._migrations (name) values (${f})`;
  });
  console.log("applied", f);
}
await sql.end();
