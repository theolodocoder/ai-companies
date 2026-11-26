// Dev helper: drops one app schema and re-runs its migration. Usage: node scripts/reset-schema.mjs larkspur 002_larkspur.sql
import postgres from "postgres";
const url = process.env.DATABASE_URL || "postgres://postgres@127.0.0.1:5433/postgres";
if (url.includes("supabase")) throw new Error("Refusing to reset a hosted database");
const sql = postgres(url, { prepare: false, max: 1, onnotice: () => {} });
await sql.unsafe(`drop schema if exists ${process.argv[2].replace(/\W/g, "")} cascade`);
await sql`delete from public._migrations where name = ${process.argv[3]}`;
await sql.end();
