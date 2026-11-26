"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CATEGORIES, CURRENCIES, FIELDS, MIN_CONFIDENCE, validate, type Extracted, type FieldKey, type Issue } from "@/lib/schema";
import { deleteDocument, reopen, resetWorkspace, saveReview } from "@/lib/review";

export type Doc = {
  id: number;
  filename: string;
  mime: string;
  size: number;
  uploaded_at: string;
  status: "processing" | "needs_review" | "approved" | "failed";
  data: Extracted | null;
  confidence: Partial<Record<FieldKey, number>> | null;
  issues: Issue[];
  error: string | null;
  model: string | null;
  ms: number | null;
  approved_by: string | null;
  edited_fields: string[];
};
type Sample = { file: string; label: string; kind: string };
type Tab = "all" | "needs_review" | "approved";

const STATUS: Record<Doc["status"], [string, string]> = {
  processing: ["Reading", "grey"],
  needs_review: ["Needs review", "amber"],
  approved: ["Approved", "green"],
  failed: ["Failed", "red"],
};

const money = (n: number | null | undefined, cur?: string | null) =>
  n === null || n === undefined ? "" : n.toLocaleString("en-US", { style: "currency", currency: cur && CURRENCIES.includes(cur as never) ? cur : "USD" });
const dateLabel = (s: string | null | undefined) => (s ? new Date(`${s}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "");

export function Documents({ docs, samples }: { docs: Doc[]; samples: Sample[] }) {
  const [tab, setTab] = useState<Tab>("all");
  const [openId, setOpenId] = useState<number | null>(null);
  const [working, setWorking] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [resetting, startReset] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const counts = { all: docs.length, needs_review: docs.filter((d) => d.status === "needs_review").length, approved: docs.filter((d) => d.status === "approved").length };
  const shown = tab === "all" ? docs : docs.filter((d) => d.status === tab);
  const open = docs.find((d) => d.id === openId);

  async function send(form: FormData, label: string) {
    setWorking((w) => [...w, label]);
    setNotice(null);
    try {
      const res = await fetch("/api/extract", { method: "POST", body: form });
      const j = await res.json().catch(() => ({}));
      if (res.status === 429) setNotice(`We're busy reading other documents. Try again in ${j.retryAfter && j.retryAfter < 90 ? `${j.retryAfter} seconds` : "a few minutes"}.`);
      else if (!res.ok) setNotice(j.error ?? "Something went wrong. Try again.");
    } catch {
      setNotice("Couldn't reach Tallyhouse. Check your connection and try again.");
    }
    setWorking((w) => w.filter((x) => x !== label));
    router.refresh();
  }

  function upload(files: FileList | null) {
    for (const f of Array.from(files ?? [])) {
      if (f.size > 4 * 1024 * 1024) {
        setNotice(`${f.name} is over 4 MB. Upload a smaller copy.`);
        continue;
      }
      const fd = new FormData();
      fd.append("file", f);
      send(fd, f.name);
    }
  }
  const trySample = (s: Sample) => {
    const fd = new FormData();
    fd.append("sample", s.file);
    send(fd, s.file);
  };
  const retry = (d: Doc) => {
    const fd = new FormData();
    fd.append("retry", String(d.id));
    send(fd, d.filename);
  };

  return (
    <div className="shell">
      <header className="top">
        <div className="brand">
          <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden>
            <path d="M9 9h14M9 9v14M15 9v14M21 9v14M9 15h14M9 21h14" stroke="var(--mint)" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
          <b>Tallyhouse</b>
        </div>
        <div className="client">
          <small>Client</small>
          Greenleaf Family Dental
        </div>
        <span className="sandbox" title="This workspace uses sample data">Sandbox</span>
        <div className="me">
          <span className="av">SW</span>
          <span>
            <b>Sam Whitaker</b>
            <small>Bookkeeper</small>
          </span>
        </div>
      </header>

      <main className="main">
        {open ? (
          <Review key={`${open.id}-${open.status}-${JSON.stringify(open.data)}`} doc={open} onBack={() => setOpenId(null)} onRetry={() => retry(open)} busy={working.includes(open.filename)} />
        ) : (
          <>
            <div className="bar">
              <div className="tabs" role="tablist">
                {(["all", "needs_review", "approved"] as Tab[]).map((t) => (
                  <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
                    {t === "all" ? "All documents" : t === "needs_review" ? "Needs review" : "Approved"}
                    <span className={`n ${t === "needs_review" && counts[t] ? "hot" : ""}`}>{counts[t]}</span>
                  </button>
                ))}
              </div>
              <div className="bar-actions">
                <a className="btn" href="/api/export" download aria-disabled={!counts.approved}>
                  Export approved to CSV
                </a>
                <button className="btn primary" onClick={() => fileInput.current?.click()}>
                  Upload documents
                </button>
                <input ref={fileInput} type="file" accept="application/pdf,image/png,image/jpeg,image/webp" multiple hidden onChange={(e) => (upload(e.target.files), (e.target.value = ""))} />
              </div>
            </div>

            {notice && (
              <p className="notice" role="status">
                {notice}
              </p>
            )}
            {working.length > 0 && (
              <p className="reading" aria-live="polite">
                <span className="spin" /> Reading {working.length === 1 ? working[0] : `${working.length} documents`}
              </p>
            )}

            <div
              className="drop"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                upload(e.dataTransfer.files);
              }}
            >
              {shown.length ? (
                <table className="table">
                  <thead>
                    <tr>
                      <th>Document</th>
                      <th>Vendor</th>
                      <th>Date</th>
                      <th>Category</th>
                      <th className="r">Total</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((d) => {
                      const [label, tone] = STATUS[d.status];
                      const flags = d.issues.length;
                      return (
                        <tr key={d.id} onClick={() => setOpenId(d.id)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setOpenId(d.id)}>
                          <td>
                            <span className="file">
                              <FileIcon mime={d.mime} />
                              <span>
                                <b>{d.filename}</b>
                                <small>
                                  {(d.size / 1024).toFixed(0)} KB, {d.data?.document_type ?? d.mime.split("/")[1]}
                                </small>
                              </span>
                            </span>
                          </td>
                          <td>{d.data?.vendor_name ?? <span className="muted">Not read yet</span>}</td>
                          <td className="nowrap">{dateLabel(d.data?.invoice_date)}</td>
                          <td>{d.data?.category}</td>
                          <td className="r num">{money(d.data?.total, d.data?.currency)}</td>
                          <td>
                            <span className={`tag ${tone}`}>{label}</span>
                            {d.status === "needs_review" && <small className="flags">{flags} to check</small>}
                            {d.status === "failed" && <small className="flags">{d.error === "busy" ? "Busy, retry" : "Couldn't read"}</small>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <div className="empty">
                  <p>{tab === "all" ? "No documents yet. Drop invoices or receipts here, or upload them." : tab === "needs_review" ? "Nothing to review. Every document passed its checks or has been approved." : "Nothing approved yet."}</p>
                </div>
              )}
            </div>

            <section className="samples" aria-label="Sample documents">
              <h2>Sample documents</h2>
              <p>Run a sample through extraction to see the checks in action.</p>
              <ul>
                {samples.map((s) => (
                  <li key={s.file}>
                    <button onClick={() => trySample(s)} disabled={working.includes(s.file)}>
                      <span className="kind">{s.kind}</span>
                      {s.label}
                    </button>
                    <a href={`/samples/${s.file}`} target="_blank" rel="noreferrer" aria-label={`Open ${s.label}`}>
                      View
                    </a>
                  </li>
                ))}
              </ul>
              <button className="link" disabled={resetting} onClick={() => startReset(() => resetWorkspace())}>
                {resetting ? "Resetting" : "Reset sample data"}
              </button>
            </section>
          </>
        )}
      </main>
      <footer className="foot">Tallyhouse Accounting is a fictional company. This is a portfolio project by Promise Okafor, built with sample data.</footer>
    </div>
  );
}

function Review({ doc, onBack, onRetry, busy }: { doc: Doc; onBack: () => void; onRetry: () => void; busy: boolean }) {
  const [data, setData] = useState<Extracted | null>(doc.data);
  const [saving, start] = useTransition();
  const conf = doc.confidence ?? {};
  // Re-run the same checks the server runs, live, as the reviewer edits. Edited fields count as confirmed.
  const issues = useMemo(() => {
    if (!data) return [];
    const c = { ...conf };
    for (const k of Object.keys(data) as FieldKey[]) if (doc.edited_fields.includes(k) || JSON.stringify(data[k]) !== JSON.stringify(doc.data?.[k])) c[k] = 1;
    return validate(data, c);
  }, [data, doc, conf]);
  const issueFor = (k: FieldKey) => issues.filter((i) => i.field === k);
  const set = <K extends keyof Extracted>(k: K, v: Extracted[K]) => setData((d) => d && { ...d, [k]: v });

  return (
    <div className="review">
      <div className="review-head">
        <button className="back" onClick={onBack}>
          ← Documents
        </button>
        <h1>{doc.filename}</h1>
        <span className={`tag ${STATUS[doc.status][1]}`}>{STATUS[doc.status][0]}</span>
        {doc.ms && <small className="muted">Read in {(doc.ms / 1000).toFixed(1)} s</small>}
      </div>
      <div className="split">
        <div className="preview">
          {doc.mime === "application/pdf" ? <iframe src={`/api/doc/${doc.id}#view=FitH`} title={doc.filename} /> : <img src={`/api/doc/${doc.id}`} alt={doc.filename} />}
        </div>
        <div className="fields">
          {!data ? (
            <div className="failed">
              <p>{doc.error === "busy" ? "We were too busy to read this document." : doc.error ?? "This document hasn't been read yet."}</p>
              <button className="btn primary" onClick={onRetry} disabled={busy}>
                {busy ? "Reading" : "Try again"}
              </button>
            </div>
          ) : (
            <>
              {issues.length > 0 ? (
                <div className="summary warn">
                  <b>{issues.length === 1 ? "1 thing to check" : `${issues.length} things to check`}</b>
                  <ul>
                    {issues.map((i, n) => (
                      <li key={n}>{i.message}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="summary ok">
                  <b>All checks pass</b> Totals add up, dates are valid and every field was read clearly.
                </div>
              )}

              <div className="grid">
                {FIELDS.map((f) => {
                  const fi = issueFor(f.key);
                  const c = conf[f.key];
                  const v = data[f.key];
                  return (
                    <label key={f.key} className={`field ${fi.length ? "flag" : ""}`}>
                      <span className="fl">
                        {f.label}
                        {c !== undefined && <Meter value={doc.edited_fields.includes(f.key) ? 1 : c} />}
                      </span>
                      {f.key === "document_type" ? (
                        <select value={data.document_type} onChange={(e) => set("document_type", e.target.value as Extracted["document_type"])}>
                          <option value="invoice">Invoice</option>
                          <option value="receipt">Receipt</option>
                          <option value="other">Other</option>
                        </select>
                      ) : f.key === "currency" ? (
                        <select value={data.currency ?? ""} onChange={(e) => set("currency", e.target.value || null)}>
                          <option value="">Choose</option>
                          {CURRENCIES.map((c) => (
                            <option key={c}>{c}</option>
                          ))}
                        </select>
                      ) : f.key === "category" ? (
                        <select value={data.category ?? ""} onChange={(e) => set("category", (e.target.value || null) as Extracted["category"])}>
                          <option value="">Choose</option>
                          {CATEGORIES.map((c) => (
                            <option key={c}>{c}</option>
                          ))}
                        </select>
                      ) : f.type === "money" ? (
                        <input inputMode="decimal" defaultValue={v === null ? "" : String(v)} onChange={(e) => set(f.key as "total", e.target.value.trim() === "" ? null : Number(e.target.value.replace(/[^\d.-]/g, "")))} />
                      ) : f.type === "date" ? (
                        <input type="date" value={(v as string) ?? ""} onChange={(e) => set(f.key as "invoice_date", e.target.value || null)} />
                      ) : (
                        <input value={(v as string) ?? ""} onChange={(e) => set(f.key as "vendor_name", e.target.value || null)} />
                      )}
                      {fi.map((i, n) => (
                        <small key={n} className="why">
                          {i.message}
                        </small>
                      ))}
                    </label>
                  );
                })}
              </div>

              <div className={`lines ${issueFor("line_items").length ? "flag" : ""}`}>
                <div className="lines-head">
                  <b>Line items</b>
                  {conf.line_items !== undefined && <Meter value={doc.edited_fields.includes("line_items") ? 1 : conf.line_items} />}
                </div>
                <table>
                  <thead>
                    <tr>
                      <th>Description</th>
                      <th className="r">Qty</th>
                      <th className="r">Unit price</th>
                      <th className="r">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.line_items.map((l, i) => (
                      <tr key={i}>
                        <td>
                          <input aria-label={`Line ${i + 1} description`} value={l.description} onChange={(e) => set("line_items", data.line_items.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} />
                        </td>
                        {(["quantity", "unit_price", "amount"] as const).map((k) => (
                          <td key={k} className="r">
                            <input
                              aria-label={`Line ${i + 1} ${k.replace("_", " ")}`}
                              inputMode="decimal"
                              defaultValue={l[k] === null ? "" : String(l[k])}
                              onChange={(e) => set("line_items", data.line_items.map((x, j) => (j === i ? { ...x, [k]: e.target.value.trim() === "" ? null : Number(e.target.value.replace(/[^\d.-]/g, "")) } : x)))}
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                    {!data.line_items.length && (
                      <tr>
                        <td colSpan={4} className="muted">
                          No line items on this document.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
                {issueFor("line_items").map((i, n) => (
                  <small key={n} className="why">
                    {i.message}
                  </small>
                ))}
              </div>

              <div className="review-actions">
                {doc.status === "approved" ? (
                  <>
                    <span className="muted">Approved by {doc.approved_by}</span>
                    <button className="btn" disabled={saving} onClick={() => start(() => reopen(doc.id))}>
                      Reopen
                    </button>
                  </>
                ) : (
                  <>
                    <button className="btn primary" disabled={saving} onClick={() => start(async () => void (await saveReview(doc.id, data, true)))}>
                      {issues.length ? `Approve with ${issues.length} open issue${issues.length > 1 ? "s" : ""}` : "Approve"}
                    </button>
                    <button className="btn" disabled={saving} onClick={() => start(async () => void (await saveReview(doc.id, data, false)))}>
                      Save changes
                    </button>
                  </>
                )}
                <button
                  className="btn danger"
                  disabled={saving}
                  onClick={() =>
                    start(async () => {
                      await deleteDocument(doc.id);
                      onBack();
                    })
                  }
                >
                  Delete
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Meter({ value }: { value: number }) {
  const pct = Math.round(value * 100);
  return (
    <span className={`meter ${value < MIN_CONFIDENCE ? "low" : ""}`} title={`${pct}% confident`}>
      <i>
        <b style={{ width: `${pct}%` }} />
      </i>
      <em>{pct}%</em>
    </span>
  );
}

const FileIcon = ({ mime }: { mime: string }) => (
  <span className={`ficon ${mime === "application/pdf" ? "pdf" : "img"}`} aria-hidden>
    {mime === "application/pdf" ? "PDF" : mime.split("/")[1].replace("jpeg", "JPG").toUpperCase()}
  </span>
);
