// Loads the Larkspur policy documents into the template workspace that every visitor's copy starts from.
// Usage: npm run ingest -w helpdesk   (add -- --no-embed to load text only, for local work without a Gemini key)
import { readdirSync, readFileSync } from "node:fs";
import { sql } from "@ai/core/db";
import { indexDocument, sectionize } from "../lib/ingest.ts";

const TPL = "00000000-0000-0000-0000-000000000000";
const dir = new URL("../corpus/", import.meta.url);
for (const file of readdirSync(dir).filter((f) => f.endsWith(".md")).sort()) {
  const raw = readFileSync(new URL(file, dir), "utf8");
  const meta = Object.fromEntries([...raw.matchAll(/^(title|audience):\s*(.+)$/gm)].map((m) => [m[1], m[2].trim()]));
  const id = file.replace(/\.md$/, "");
  await sql`insert into larkspur.documents (ws, id, title, audience, source, filename, status)
    values (${TPL}, ${id}, ${meta.title}, ${meta.audience}, 'policy', ${file}, 'indexing')
    on conflict (ws, id) do update set title = excluded.title, audience = excluded.audience, status = 'indexing'`;
  const sections = sectionize(raw);
  await indexDocument(TPL, id, meta.title, sections, !process.argv.includes("--no-embed"));
  console.log(`${id}: ${sections.length} sections`);
}
// Visitor workspaces copied the old documents; drop them so they are rebuilt from the new template.
await sql`delete from larkspur.workspaces where id <> ${TPL}`;
await sql.end();
