import Link from "next/link";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { UploadDoc } from "@/components/upload";
import { DeleteDoc } from "@/components/delete-doc";
import { ws } from "@/lib/session";
import { dayYear } from "@/lib/format";

export const dynamic = "force-dynamic";
const AUD: Record<string, string> = { tenant: "Residents", owner: "Owners", all: "Everyone" };
const SRC: Record<string, string> = { policy: "Standard policy", upload: "Uploaded", answer: "Written by the team" };

export default async function Knowledge() {
  const w = await ws();
  const docs = await sql`select d.*, count(c.id)::int as sections,
      (select count(*)::int from larkspur.questions q, jsonb_array_elements(q.citations) e where q.ws = d.ws and e->>'doc_id' = d.id) as cited
    from larkspur.documents d left join larkspur.chunks c on c.ws = d.ws and c.doc_id = d.id
    where d.ws = ${w} group by d.ws, d.id order by d.source desc, d.title`;
  return (
    <Shell title="Knowledge base">
      <div className="grid2" style={{ gridTemplateColumns: "minmax(0, 1.7fr) minmax(0, 1fr)", alignItems: "start" }}>
        <div className="card table-card">
          <table className="t">
            <thead>
              <tr>
                <th>Document</th>
                <th>Visible to</th>
                <th className="r">Sections</th>
                <th className="r">Times cited</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {docs.map((d) => (
                <tr key={d.id}>
                  <td>
                    <Link className="row-link" href={`/manage/knowledge/${d.id}`}>
                      {d.title}
                    </Link>
                    <small>
                      {SRC[d.source]}, updated {dayYear(d.updated_at)}
                    </small>
                  </td>
                  <td>{AUD[d.audience]}</td>
                  <td className="r">{d.sections}</td>
                  <td className="r">{d.cited}</td>
                  <td>
                    <span className={`pill ${d.status === "ready" ? "p-green" : d.status === "failed" ? "p-red" : "p-amber"}`}>{d.status === "ready" ? "Live" : d.status === "failed" ? "Failed" : "Indexing"}</span>
                    {d.error && <small style={{ color: "var(--red)" }}>{d.error}</small>}
                  </td>
                  <td className="r">{d.source !== "policy" && <DeleteDoc id={d.id} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="stack">
          <div className="card card-b" style={{ paddingTop: 16 }}>
            <b style={{ display: "block", marginBottom: 12 }}>Add a document</b>
            <UploadDoc />
          </div>
          <div className="card card-b small muted" style={{ paddingTop: 14 }}>
            The assistant only answers from documents marked Live, and only shows each document to the people it&apos;s visible to. Owners never see resident-only answers and residents never see the owner agreement.
          </div>
        </div>
      </div>
    </Shell>
  );
}
