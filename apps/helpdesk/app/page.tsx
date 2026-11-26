import { join } from "node:path";
import { loadCorpus } from "@/lib/corpus";
import { HelpDesk, type Doc } from "./help-desk";

export default function Page() {
  const clauses = loadCorpus(join(process.cwd(), "corpus"));
  const docs = new Map<string, Doc>();
  for (const c of clauses) {
    const d = docs.get(c.doc_id) ?? { id: c.doc_id, title: c.doc_title, audience: c.audience, clauses: [] };
    d.clauses.push({ id: c.id, clause: c.clause, heading: c.heading, body: c.body });
    docs.set(c.doc_id, d);
  }
  return <HelpDesk docs={[...docs.values()]} />;
}
