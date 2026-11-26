"use client";

import { useEffect, useRef, useState } from "react";
import type { Answer, Audience, Citation } from "@/lib/answer";
import { CONTACTS } from "@/lib/contacts";

export type Doc = { id: string; title: string; audience: string; clauses: { id: string; clause: string; heading: string; body: string }[] };

type Turn =
  | { id: number; q: string; state: "loading" }
  | { id: number; q: string; state: "done"; a: Answer }
  | { id: number; q: string; state: "busy"; retryAfter: number }
  | { id: number; q: string; state: "error"; message: string };

const PEOPLE: Record<Audience, { name: string; initials: string; detail: string }> = {
  tenant: { name: "Maya Ortiz", initials: "MO", detail: "Resident, Apt 4C" },
  owner: { name: "Daniel Reyes", initials: "DR", detail: "Owner, 2 properties" },
};

const STARTERS: Record<Audience, string[]> = {
  tenant: [
    "If I pay rent on the 4th, is it late?",
    "Can I get a 90 lb dog?",
    "My kitchen sink is leaking under the cabinet. What do I do?",
    "How long until I get my deposit back after moving out?",
  ],
  owner: [
    "When do I get paid each month?",
    "Do you need my approval for a $1,200 water heater replacement?",
    "What does it cost if I end the agreement after 6 months?",
    "What income do tenants need to qualify?",
  ],
};

export function HelpDesk({ docs }: { docs: Doc[] }) {
  const [audience, setAudience] = useState<Audience>("tenant");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState<{ docId: string; clauseId?: string; quote?: string } | null>(null);
  const [menu, setMenu] = useState(false);
  const threadEnd = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);
  const busy = turns.some((t) => t.state === "loading");
  const myDocs = docs.filter((d) => d.audience === "all" || d.audience === audience);

  useEffect(() => {
    threadEnd.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns]);

  async function ask(q: string, replaceId?: number) {
    q = q.trim();
    if (q.length < 3 || busy) return;
    const id = replaceId ?? nextId.current++;
    const put = (t: Turn) => setTurns((ts) => (ts.some((x) => x.id === id) ? ts.map((x) => (x.id === id ? t : x)) : [...ts, t]));
    put({ id, q, state: "loading" });
    setDraft("");
    try {
      const res = await fetch("/api/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: q, audience }) });
      const json = await res.json();
      if (res.status === 429) return put({ id, q, state: "busy", retryAfter: json.retryAfter ?? 30 });
      if (!res.ok) return put({ id, q, state: "error", message: json.error ?? "Something went wrong. Please try again." });
      put({ id, q, state: "done", a: json });
      const first = (json as Answer).citations[0];
      if (first) show(first);
    } catch {
      put({ id, q, state: "error", message: "Couldn't reach the help center. Check your connection and try again." });
    }
  }

  function show(c: Citation) {
    setOpen({ docId: c.id.slice(0, c.id.lastIndexOf("-")), clauseId: c.id, quote: c.quote });
  }

  function switchTo(a: Audience) {
    setAudience(a);
    setTurns([]);
    setOpen(null);
    setMenu(false);
  }

  const person = PEOPLE[audience];
  const doc = open && docs.find((d) => d.id === open.docId);

  return (
    <div className="shell">
      <header className="top">
        <div className="brand">
          <Logo />
          <span>Larkspur Row</span>
        </div>
        <nav className="crumbs" aria-label="Section">Help center</nav>
        <span className="sandbox" title="This workspace uses sample data">Sandbox</span>
        <div className="me">
          <button className="me-btn" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
            <span className={`av ${audience}`}>{person.initials}</span>
            <span className="me-text">
              <b>{person.name}</b>
              <small>{person.detail}</small>
            </span>
            <Chevron />
          </button>
          {menu && (
            <div className="menu" role="menu">
              <p>Switch account</p>
              {(Object.keys(PEOPLE) as Audience[]).map((a) => (
                <button key={a} role="menuitemradio" aria-checked={a === audience} onClick={() => switchTo(a)}>
                  <span className={`av ${a}`}>{PEOPLE[a].initials}</span>
                  <span>
                    <b>{PEOPLE[a].name}</b>
                    <small>{PEOPLE[a].detail}</small>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      <main className="cols">
        <section className="ask" aria-label="Questions">
          <div className="thread">
            {turns.length === 0 ? (
              <div className="empty">
                <h1>What do you need to know?</h1>
                <p>
                  Answers come straight from {audience === "owner" ? "your management agreement" : "your lease and Larkspur Row policies"}, with the
                  clause they come from. If it isn&apos;t written down, we&apos;ll tell you who to call instead.
                </p>
                <ul className="starters">
                  {STARTERS[audience].map((s) => (
                    <li key={s}>
                      <button onClick={() => ask(s)}>{s}</button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              turns.map((t) => <TurnView key={t.id} t={t} onCite={show} onRetry={() => ask(t.q, t.id)} activeClause={open?.clauseId} />)
            )}
            <div ref={threadEnd} />
          </div>
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault();
              ask(draft);
            }}
          >
            <label htmlFor="q" className="sr">Your question</label>
            <textarea
              id="q"
              rows={1}
              maxLength={500}
              value={draft}
              placeholder={audience === "owner" ? "Ask about fees, payouts, repairs or tenants" : "Ask about rent, repairs, pets, parking or moving out"}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  ask(draft);
                }
              }}
            />
            <button type="submit" disabled={busy || draft.trim().length < 3}>Ask</button>
          </form>
        </section>

        <aside className="paper" aria-label="Documents">
          {doc ? (
            <DocView doc={doc} clauseId={open?.clauseId} quote={open?.quote} onBack={() => setOpen(null)} />
          ) : (
            <div className="library">
              <h2>Your documents</h2>
              <ul>
                {myDocs.map((d) => (
                  <li key={d.id}>
                    <button onClick={() => setOpen({ docId: d.id })}>
                      <DocIcon />
                      <span>
                        <b>{d.title}</b>
                        <small>{d.clauses.length} clauses</small>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </main>

      <footer className="foot">
        Larkspur Row Residential is a fictional company. This is a portfolio project by Promise Okafor, built with sample data.
      </footer>
    </div>
  );
}

function TurnView({ t, onCite, onRetry, activeClause }: { t: Turn; onCite: (c: Citation) => void; onRetry: () => void; activeClause?: string }) {
  return (
    <article className="turn">
      <p className="q">{t.q}</p>
      {t.state === "loading" && (
        <div className="a pending" aria-live="polite">
          <span className="bar" />
          Checking your documents
        </div>
      )}
      {t.state === "busy" && (
        <div className="a note" role="status">
          <p>The help center is busy right now. Please try again in {t.retryAfter < 90 ? `${t.retryAfter} seconds` : `${Math.ceil(t.retryAfter / 60)} minutes`}.</p>
          <button className="link" onClick={onRetry}>Try again</button>
        </div>
      )}
      {t.state === "error" && (
        <div className="a note" role="alert">
          <p>{t.message}</p>
          <button className="link" onClick={onRetry}>Try again</button>
        </div>
      )}
      {t.state === "done" && t.a.status === "answered" && (
        <div className="a">
          <p className="answer">
            {t.a.answer.split(/(\[\d+\])/).map((part, i) => {
              const m = part.match(/^\[(\d+)\]$/);
              const c = m && t.a.citations[+m[1] - 1];
              return c ? (
                <button key={i} className={`ref ${activeClause === c.id ? "on" : ""}`} onClick={() => onCite(c)} aria-label={`Source ${m[1]}: ${c.doc_title}, clause ${c.clause}`}>
                  {m[1]}
                </button>
              ) : (
                part
              );
            })}
          </p>
          <ol className="cites">
            {t.a.citations.map((c, i) => (
              <li key={i}>
                <button className={activeClause === c.id ? "on" : ""} onClick={() => onCite(c)}>
                  <span className="n">{i + 1}</span>
                  <span>
                    <b>{c.doc_title}, clause {c.clause}</b>
                    <q>{c.quote}</q>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
      {t.state === "done" && t.a.status === "abstained" && <Abstained route={t.a.route} />}
    </article>
  );
}

function Abstained({ route }: { route: Answer["route"] }) {
  const c = CONTACTS[route];
  return (
    <div className="a abstain">
      <p>
        I can&apos;t find this in your documents, so I won&apos;t guess. {c.team} can give you a proper answer.
      </p>
      <a className="contact" href={`tel:${c.phone.replace(/\D/g, "")}`}>
        <PhoneIcon />
        <span>
          <b>{c.team}</b>
          <small>
            {c.phone}, {c.when}
          </small>
        </span>
      </a>
    </div>
  );
}

function DocView({ doc, clauseId, quote, onBack }: { doc: Doc; clauseId?: string; quote?: string; onBack: () => void }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.querySelector(".hit")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [clauseId, doc.id]);
  return (
    <article className="doc" ref={ref}>
      <button className="back" onClick={onBack}>
        <Chevron left /> All documents
      </button>
      <h2>{doc.title}</h2>
      {doc.clauses.map((c) => (
        <section key={c.id} className={c.id === clauseId ? "hit" : ""} aria-current={c.id === clauseId ? "true" : undefined}>
          <h3>
            <span>{c.clause}</span> {c.heading}
          </h3>
          <p>{c.id === clauseId && quote ? <Highlight body={c.body} quote={quote} /> : c.body}</p>
        </section>
      ))}
    </article>
  );
}

/** Marks the cited quote inside the clause text. Falls back to the plain clause if it can't be located. */
function Highlight({ body, quote }: { body: string; quote: string }) {
  const q = quote.replace(/[.\s]+$/, "");
  const i = body.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return <>{body}</>;
  return (
    <>
      {body.slice(0, i)}
      <mark>{body.slice(i, i + q.length)}</mark>
      {body.slice(i + q.length)}
    </>
  );
}

const Logo = () => (
  <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden>
    <rect width="32" height="32" rx="8" fill="var(--ink)" />
    <g fill="var(--bloom)">
      <ellipse cx="16" cy="8" rx="3" ry="3.4" />
      <ellipse cx="12.4" cy="13.2" rx="3" ry="3.4" />
      <ellipse cx="19.6" cy="13.2" rx="3" ry="3.4" />
      <ellipse cx="16" cy="18.4" rx="3" ry="3.4" />
    </g>
    <rect x="15.2" y="20" width="1.6" height="8" rx=".8" fill="var(--stem)" />
  </svg>
);
const Chevron = ({ left }: { left?: boolean }) => (
  <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden style={left ? { transform: "rotate(90deg)" } : undefined}>
    <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const DocIcon = () => (
  <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden>
    <path d="M5 2.5h6.5L15 6v11.5H5z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    <path d="M7.5 9.5h5M7.5 12.5h5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
);
const PhoneIcon = () => (
  <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden>
    <path d="M6.5 3h-2A1.5 1.5 0 003 4.5C3 11.4 8.6 17 15.5 17a1.5 1.5 0 001.5-1.5v-2l-3.5-1.5-1.5 1.5a8 8 0 01-4.5-4.5L9 7.5 7.5 4z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
  </svg>
);
