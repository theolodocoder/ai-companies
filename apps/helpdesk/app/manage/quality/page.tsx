import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { ws } from "@/lib/session";

export const dynamic = "force-dynamic";

type Results = {
  date: string; model: string; embeddings: string; overall: string; answeredWithCorrectClause: string; refusedWhenNotInDocs: string; retrievalRecallAt6: string; citationPrecision: string;
  cases: { q: string; audience: string; expect: string[] | "abstain"; pass: boolean; got: string }[];
};

export default async function Quality() {
  const w = await ws();
  const results: Results | null = await readFile(join(process.cwd(), "evals", "results.json"), "utf8").then((t) => JSON.parse(t), () => null);
  const cases: { q: string; expect: string[] | "abstain"; audience: string }[] = JSON.parse(await readFile(join(process.cwd(), "evals", "cases.json"), "utf8"));
  const [live] = await sql`select count(*)::int as total, count(*) filter (where status = 'answered')::int as answered,
      count(*) filter (where feedback = 'helpful')::int as helpful, count(*) filter (where feedback = 'wrong')::int as wrong,
      coalesce(avg(jsonb_array_length(citations)) filter (where status = 'answered'), 0)::float as cites
    from larkspur.questions where ws = ${w}`;
  const names = new Map(
    (await sql`select c.id, d.title, c.clause from larkspur.chunks c join larkspur.documents d on d.ws = c.ws and d.id = c.doc_id where c.ws = ${w}`).map((r) => [r.id, `${r.title}, ${r.clause}`]),
  );
  return (
    <Shell title="Answer quality">
      <div className="stack">
        <div className="card card-b" style={{ paddingTop: 16 }}>
          <b style={{ display: "block", marginBottom: 4 }}>How answers are kept honest</b>
          <p className="muted small" style={{ margin: 0, maxWidth: "80ch" }}>
            Every answer must quote the exact words it relies on, and we check that each quote really appears in the cited section before showing it. If the
            best match is too weak, or the quote can&apos;t be found, the assistant refuses and routes the person to the right team instead of guessing.
          </p>
        </div>
        <div className="grid4">
          <div className="card stat">
            <small>Test set, passed</small>
            <b>{results ? results.overall.split(" ")[0] : "Not run"}</b>
            <span>{results ? `${results.overall.split(" ")[1]} on ${results.date}` : `${cases.length} questions ready`}</span>
          </div>
          <div className="card stat">
            <small>Correct section cited</small>
            <b>{results ? results.answeredWithCorrectClause.split(" ")[0] : "Not run"}</b>
            <span>answerable questions</span>
          </div>
          <div className="card stat">
            <small>Refused when not covered</small>
            <b>{results ? results.refusedWhenNotInDocs.split(" ")[0] : "Not run"}</b>
            <span>questions it must not answer</span>
          </div>
          <div className="card stat">
            <small>Your residents, all time</small>
            <b>{live.total}</b>
            <span>
              {live.helpful} helpful, {live.wrong} not right
            </span>
          </div>
        </div>
        <div className="card table-card">
          <div className="card-h">
            <h2>Test set</h2>
            <span className="muted small">
              {results ? `Last run ${results.date} with ${results.model}` : "Run it with npm run eval -w helpdesk"}
            </span>
          </div>
          <table className="t">
            <thead>
              <tr>
                <th>Question</th>
                <th>Asked as</th>
                <th>Should</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {cases.map((c, i) => {
                const r = results?.cases.find((x) => x.q === c.q);
                return (
                  <tr key={i}>
                    <td>{c.q}</td>
                    <td>{c.audience === "owner" ? "Owner" : "Resident"}</td>
                    <td className="small">{c.expect === "abstain" ? "Refuse, not in the documents" : c.expect.map((id) => names.get(id) ?? id).join(" or ")}</td>
                    <td>
                      {r ? <span className={`pill ${r.pass ? "p-green" : "p-red"}`}>{r.pass ? "Pass" : "Fail"}</span> : <span className="muted">Not run</span>}
                      {r && !r.pass && <small>{r.got}</small>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </Shell>
  );
}
