import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText } from "lucide-react";
import { sql } from "@ai/core/db";
import { dayYear } from "@/lib/format";

export async function DocList({ ws, audience, base }: { ws: string; audience: "tenant" | "owner"; base: string }) {
  const docs = await sql`select d.id, d.title, d.updated_at, d.source, count(c.id)::int as sections from larkspur.documents d
    left join larkspur.chunks c on c.ws = d.ws and c.doc_id = d.id
    where d.ws = ${ws} and d.status = 'ready' and d.audience in ('all', ${audience}) group by d.id, d.ws order by d.source, d.title`;
  return (
    <div className="card doc-list">
      <div className="card-h">
        <h2>{audience === "owner" ? "Your agreement and policies" : "Your lease and building policies"}</h2>
      </div>
      {docs.map((d) => (
        <Link key={d.id} href={`${base}/${d.id}`}>
          <FileText size={18} className="muted" aria-hidden />
          <span style={{ flex: 1 }}>
            <b>{d.title}</b>
            <span className="muted small">
              {d.sections} sections, updated {dayYear(d.updated_at)}
            </span>
          </span>
        </Link>
      ))}
    </div>
  );
}

/** A document with the cited section highlighted and the exact quoted words marked. */
export async function DocView({ ws, id, clause, quote, audience }: { ws: string; id: string; clause?: string; quote?: string; audience?: "tenant" | "owner" }) {
  const [doc] = await sql`select * from larkspur.documents where ws = ${ws} and id = ${id} and (${audience ?? null}::text is null or audience in ('all', ${audience ?? "x"}))`;
  if (!doc) notFound();
  const sections = await sql`select id, clause, heading, body from larkspur.chunks where ws = ${ws} and doc_id = ${id} order by ord`;
  return (
    <article className="doc">
      <h2>{doc.title}</h2>
      <div className="meta">
        {sections.length} sections, updated {dayYear(doc.updated_at)}
        {doc.source === "answer" ? ", written by the Larkspur team" : ""}
      </div>
      {sections.map((s) => {
        const hit = s.id === clause;
        let body: React.ReactNode = s.body;
        if (hit && quote) {
          const q = quote.replace(/[.\s]+$/, "");
          const i = s.body.toLowerCase().indexOf(q.toLowerCase());
          if (i >= 0)
            body = (
              <>
                {s.body.slice(0, i)}
                <mark>{s.body.slice(i, i + q.length)}</mark>
                {s.body.slice(i + q.length)}
              </>
            );
        }
        return (
          <section key={s.id} id={s.id} className={hit ? "hit" : undefined} aria-current={hit ? "true" : undefined}>
            <h3>
              <span>{s.clause}</span>
              {s.heading}
            </h3>
            <p>{body}</p>
          </section>
        );
      })}
      {clause && <script dangerouslySetInnerHTML={{ __html: `document.getElementById(${JSON.stringify(clause)})?.scrollIntoView({block:"center"})` }} />}
    </article>
  );
}
