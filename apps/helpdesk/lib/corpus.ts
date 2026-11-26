import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export type Clause = { id: string; doc_id: string; doc_title: string; clause: string; heading: string; body: string; audience: "tenant" | "owner" | "all" };

/** Parses corpus/*.md: front matter (title, audience) then one "## <clause> <heading>" section per clause. */
export function loadCorpus(dir: string): Clause[] {
  const out: Clause[] = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".md")).sort()) {
    const doc_id = file.replace(/\.md$/, "");
    const raw = readFileSync(join(dir, file), "utf8");
    const fm = raw.match(/^---\n([\s\S]*?)\n---\n/);
    if (!fm) throw new Error(`${file}: missing front matter`);
    const meta = Object.fromEntries(fm[1].split("\n").map((l) => l.split(/:\s*/, 2) as [string, string]));
    for (const sec of raw.slice(fm[0].length).split(/^## /m).filter((s) => s.trim())) {
      const [head, ...rest] = sec.split("\n");
      const m = head.match(/^([\d.]+)\s+(.+)$/);
      if (!m) throw new Error(`${file}: bad heading "${head}"`);
      out.push({ id: `${doc_id}-${m[1]}`, doc_id, doc_title: meta.title, clause: m[1], heading: m[2], body: rest.join(" ").replace(/\s+/g, " ").trim(), audience: meta.audience as Clause["audience"] });
    }
  }
  return out;
}
