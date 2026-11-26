"use client";

import { useEffect, useRef, useState } from "react";
import { Sparkles, Phone, ThumbsUp, ThumbsDown, X } from "lucide-react";
import type { Answer } from "@/lib/answer";
import { CONTACTS } from "@/lib/contacts";
import { rateAnswer } from "@/lib/actions";

type Turn =
  | { key: number; q: string; state: "loading" }
  | { key: number; q: string; state: "done"; a: Answer & { id?: number } }
  | { key: number; q: string; state: "busy"; retryAfter: number }
  | { key: number; q: string; state: "error"; message: string };

type Props = {
  variant: "panel" | "page" | "widget";
  title: string;
  subtitle: string;
  starters: string[];
  placeholder: string;
  /** Where citations link to. Omitted in the public widget. */
  docBase?: string;
  widgetKey?: string;
  initial?: string;
  onClose?: () => void;
};

export function Ask({ variant, title, subtitle, starters, placeholder, docBase, widgetKey, initial, onClose }: Props) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [votes, setVotes] = useState<Record<number, "helpful" | "wrong" | null>>({});
  const end = useRef<HTMLDivElement>(null);
  const next = useRef(1);
  const asked = useRef(false);
  const busy = turns.some((t) => t.state === "loading");

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns]);
  useEffect(() => {
    if (initial && !asked.current) {
      asked.current = true;
      ask(initial);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  async function ask(q: string, key?: number) {
    q = q.trim();
    if (q.length < 3 || busy) return;
    const k = key ?? next.current++;
    const put = (t: Turn) => setTurns((ts) => (ts.some((x) => x.key === k) ? ts.map((x) => (x.key === k ? t : x)) : [...ts, t]));
    put({ key: k, q, state: "loading" });
    setDraft("");
    try {
      const res = await fetch(widgetKey ? "/api/widget/ask" : "/api/ask", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(widgetKey ? { question: q, key: widgetKey } : { question: q }),
      });
      const j = await res.json();
      if (res.status === 429) return put({ key: k, q, state: "busy", retryAfter: j.retryAfter ?? 30 });
      if (!res.ok) return put({ key: k, q, state: "error", message: j.error ?? "Something went wrong. Please try again." });
      put({ key: k, q, state: "done", a: j });
    } catch {
      put({ key: k, q, state: "error", message: "Couldn't connect. Check your connection and try again." });
    }
  }

  async function vote(id: number, v: "helpful" | "wrong") {
    const nv = votes[id] === v ? null : v;
    setVotes((x) => ({ ...x, [id]: nv }));
    if (!widgetKey) await rateAnswer(id, nv);
  }

  return (
    <section className={`assist ${variant}`} aria-label={title}>
      <div className="assist-h">
        <span className="mk">
          <Sparkles size={16} aria-hidden />
        </span>
        <span>
          <b>{title}</b>
          <small>{subtitle}</small>
        </span>
        {onClose && (
          <button className="btn ghost sm" style={{ marginLeft: "auto" }} onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        )}
      </div>
      <div className="thread">
        {turns.length === 0 && (
          <div className="starters">
            {starters.map((s) => (
              <button key={s} onClick={() => ask(s)}>
                {s}
              </button>
            ))}
          </div>
        )}
        {turns.map((t) => (
          <div key={t.key} style={{ display: "grid", gap: 10 }}>
            <div className="qb">{t.q}</div>
            {t.state === "loading" && (
              <div className="pending" aria-live="polite">
                <span className="bar-anim" />
                Checking the lease and policies
              </div>
            )}
            {t.state === "busy" && (
              <div className="notice" role="status">
                Lots of questions right now. Please try again in {t.retryAfter < 90 ? `${t.retryAfter} seconds` : `${Math.ceil(t.retryAfter / 60)} minutes`}.{" "}
                <button className="btn sm" onClick={() => ask(t.q, t.key)}>
                  Try again
                </button>
              </div>
            )}
            {t.state === "error" && (
              <div className="notice bad" role="alert">
                {t.message}{" "}
                <button className="btn sm" onClick={() => ask(t.q, t.key)}>
                  Try again
                </button>
              </div>
            )}
            {t.state === "done" && t.a.status === "answered" && (
              <>
                <p className="ab">
                  {t.a.answer.split(/(\[\d+\])/).map((part, i) => {
                    const m = part.match(/^\[(\d+)\]$/);
                    const c = m && t.a.citations[+m[1] - 1];
                    if (!c) return part;
                    return docBase ? (
                      <a key={i} className="ref" href={`${docBase}/${c.doc_id}?clause=${encodeURIComponent(c.id)}&q=${encodeURIComponent(c.quote)}`} title={`${c.doc_title}, ${c.clause}`}>
                        {m![1]}
                      </a>
                    ) : (
                      <span key={i} className="ref">
                        {m![1]}
                      </span>
                    );
                  })}
                </p>
                <div className="srcs">
                  {t.a.citations.map((c, i) => {
                    const inner = (
                      <>
                        <b>
                          {i + 1}. {c.doc_title}, section {c.clause}
                        </b>
                        <q>{c.quote}</q>
                      </>
                    );
                    return docBase ? (
                      <a key={i} className="src" href={`${docBase}/${c.doc_id}?clause=${encodeURIComponent(c.id)}&q=${encodeURIComponent(c.quote)}`}>
                        {inner}
                      </a>
                    ) : (
                      <div key={i} className="src">
                        {inner}
                      </div>
                    );
                  })}
                </div>
                {t.a.id && (
                  <div className="feedback">
                    Was this helpful?
                    <button aria-pressed={votes[t.a.id] === "helpful"} onClick={() => vote(t.a.id!, "helpful")}>
                      <ThumbsUp size={13} aria-hidden /> Yes
                    </button>
                    <button aria-pressed={votes[t.a.id] === "wrong"} onClick={() => vote(t.a.id!, "wrong")}>
                      <ThumbsDown size={13} aria-hidden /> Not right
                    </button>
                  </div>
                )}
              </>
            )}
            {t.state === "done" && t.a.status === "abstained" && (
              <div className="abst">
                <div>That isn&apos;t covered in the lease or our policies, so I won&apos;t guess. We&apos;ve passed your question to the team.</div>
                <div className="who">
                  <span className="av">
                    <Phone size={14} aria-hidden />
                  </span>
                  <span>
                    <b>{CONTACTS[t.a.route].team}</b>
                    <span className="muted">
                      {CONTACTS[t.a.route].phone}, {CONTACTS[t.a.route].when}
                    </span>
                  </span>
                </div>
              </div>
            )}
          </div>
        ))}
        <div ref={end} />
      </div>
      <form
        className="compose"
        onSubmit={(e) => {
          e.preventDefault();
          ask(draft);
        }}
      >
        <label htmlFor={`q-${variant}`} className="sr">
          Your question
        </label>
        <textarea
          id={`q-${variant}`}
          rows={1}
          maxLength={500}
          value={draft}
          placeholder={placeholder}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              ask(draft);
            }
          }}
        />
        <button className="btn primary" type="submit" disabled={busy || draft.trim().length < 3}>
          Ask
        </button>
      </form>
    </section>
  );
}
