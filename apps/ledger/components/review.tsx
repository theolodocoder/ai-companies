"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, BookmarkPlus, CheckCircle2, Copy, Landmark, Wand2 } from "lucide-react";
import { ACCOUNT, CATEGORIES, CURRENCIES, FIELDS, validate, type Extracted, type FieldKey, type Issue } from "@/lib/schema";
import { discardDocument, reopen, saveReview, saveRule } from "@/lib/review";
import { RetryButton } from "./retry";

export type ReviewDoc = {
  id: number; client: string; filename: string; mime: string; status: string; data: Extracted | null; confidence: Partial<Record<FieldKey, number>> | null;
  issues: Issue[]; error: string | null; model: string | null; ms: number | null; approved_by: string | null; edited_fields: string[];
  duplicate_of: number | null; rule_applied: string | null; paid_by: string | null; next: number | null;
};

export function Review({ doc, minConfidence, rules }: { doc: ReviewDoc; minConfidence: number; rules: Record<string, string> }) {
  const [data, setData] = useState<Extracted | null>(doc.data);
  const [saving, start] = useTransition();
  const [ruleSaved, setRuleSaved] = useState(false);
  const router = useRouter();
  const conf = doc.confidence ?? {};
  const locked = doc.status === "exported";

  // The same checks the server runs, live, as the reviewer edits. Edited fields count as confirmed.
  const issues = useMemo(() => {
    if (!data) return [];
    const c = { ...conf };
    for (const k of Object.keys(data) as FieldKey[]) if (doc.edited_fields.includes(k) || JSON.stringify(data[k]) !== JSON.stringify(doc.data?.[k])) c[k] = 1;
    const live = validate(data, c, new Date(), minConfidence);
    return [...doc.issues.filter((i) => i.kind === "duplicate"), ...live];
  }, [data, doc, conf, minConfidence]);
  const issueFor = (k: FieldKey) => issues.filter((i) => i.field === k);
  const set = <K extends keyof Extracted>(k: K, v: Extracted[K]) => setData((d) => d && { ...d, [k]: v });
  const vendor = data?.vendor_name ?? "";
  const categoryChanged = !!data && data.category !== doc.data?.category && !!vendor && rules[vendor.toLowerCase()] !== data.category;

  async function act(approve: boolean) {
    start(async () => {
      await saveReview(doc.id, data, approve);
      if (approve && doc.next) router.push(`/c/${doc.client}/documents/${doc.next}`);
    });
  }

  return (
    <div className="split">
      <div className="preview">
        {doc.mime === "application/pdf" ? <iframe src={`/api/doc/${doc.id}#view=FitH&navpanes=0&toolbar=0`} title={doc.filename} /> : <img src={`/api/doc/${doc.id}`} alt={doc.filename} />}
      </div>
      <div className="fields">
        {!data ? (
          <div className="failed">
            <p>{doc.error === "busy" ? "The reader was busy when this arrived." : (doc.error ?? "This document hasn't been read yet.")}</p>
            <RetryButton id={doc.id} label="Read it now" />
          </div>
        ) : (
          <>
            {doc.duplicate_of && (
              <div className="dup" style={{ marginBottom: 12 }}>
                <b style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <Copy size={15} aria-hidden /> This looks like a bill you already have
                </b>
                {issues.find((i) => i.kind === "duplicate")?.message}.{" "}
                <Link href={`/c/${doc.client}/documents/${doc.duplicate_of}`}>Open the original</Link>
              </div>
            )}
            {issues.filter((i) => i.kind !== "duplicate").length > 0 ? (
              <div className="summary warn">
                <b style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <AlertTriangle size={15} aria-hidden /> {issues.filter((i) => i.kind !== "duplicate").length === 1 ? "1 thing to check" : `${issues.filter((i) => i.kind !== "duplicate").length} things to check`}
                </b>
                <ul>
                  {issues.filter((i) => i.kind !== "duplicate").map((i, n) => (
                    <li key={n}>{i.message}</li>
                  ))}
                </ul>
              </div>
            ) : (
              !doc.duplicate_of && (
                <div className="summary ok">
                  <b style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                    <CheckCircle2 size={15} aria-hidden /> All checks pass.
                  </b>{" "}
                  Totals add up, dates are valid and every field was read clearly.
                </div>
              )
            )}
            {doc.rule_applied && (
              <p className="rule" style={{ display: "flex", gap: 6, alignItems: "center", margin: "0 0 12px" }}>
                <Wand2 size={14} aria-hidden /> {doc.rule_applied}
              </p>
            )}

            <fieldset disabled={locked} style={{ border: 0, padding: 0, margin: 0 }}>
              <div className="grid">
                {FIELDS.map((f) => {
                  const fi = issueFor(f.key).filter((i) => i.kind !== "duplicate");
                  const c = conf[f.key];
                  const v = data[f.key];
                  return (
                    <label key={f.key} className={`field ${fi.length ? "flag" : ""}`}>
                      <span className="fl">
                        {f.label}
                        {c !== undefined && <Meter value={doc.edited_fields.includes(f.key) ? 1 : c} low={minConfidence} />}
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
                          {CURRENCIES.map((x) => <option key={x}>{x}</option>)}
                        </select>
                      ) : f.key === "category" ? (
                        <select value={data.category ?? ""} onChange={(e) => (set("category", (e.target.value || null) as Extracted["category"]), setRuleSaved(false))}>
                          <option value="">Choose</option>
                          {CATEGORIES.map((x) => <option key={x} value={x}>{x} ({ACCOUNT[x]})</option>)}
                        </select>
                      ) : f.type === "money" ? (
                        <input inputMode="decimal" defaultValue={v === null ? "" : String(v)} onChange={(e) => set(f.key as "total", e.target.value.trim() === "" ? null : Number(e.target.value.replace(/[^\d.-]/g, "")))} />
                      ) : f.type === "date" ? (
                        <input type="date" value={(v as string) ?? ""} onChange={(e) => set(f.key as "invoice_date", e.target.value || null)} />
                      ) : (
                        <input value={(v as string) ?? ""} onChange={(e) => set(f.key as "vendor_name", e.target.value || null)} />
                      )}
                      {fi.map((i, n) => (
                        <small key={n} className="why">{i.message}</small>
                      ))}
                    </label>
                  );
                })}
              </div>

              {categoryChanged && !ruleSaved && (
                <div className="rule" style={{ marginTop: 12, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                  <BookmarkPlus size={15} aria-hidden />
                  <span style={{ flex: 1 }}>Always file {vendor} under {data.category}?</span>
                  <button type="button" className="btn sm" onClick={async () => (await saveRule({ client: doc.client, vendor, category: data.category!, auto: false }), setRuleSaved(true))}>
                    Save as a rule
                  </button>
                </div>
              )}
              {ruleSaved && <p className="notice ok small" style={{ marginTop: 12 }}>Saved. The next bill from {vendor} goes to {data.category} automatically.</p>}

              <div className={`lines ${issueFor("line_items").length ? "flag" : ""}`}>
                <div className="lines-head">
                  <b>Line items</b>
                  {conf.line_items !== undefined && <Meter value={doc.edited_fields.includes("line_items") ? 1 : conf.line_items} low={minConfidence} />}
                </div>
                <table>
                  <thead><tr><th>Description</th><th className="r">Qty</th><th className="r">Unit price</th><th className="r">Amount</th></tr></thead>
                  <tbody>
                    {data.line_items.map((l, i) => (
                      <tr key={i}>
                        <td><input aria-label={`Line ${i + 1} description`} value={l.description} onChange={(e) => set("line_items", data.line_items.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} /></td>
                        {(["quantity", "unit_price", "amount"] as const).map((k) => (
                          <td key={k} className="r">
                            <input aria-label={`Line ${i + 1} ${k.replace("_", " ")}`} inputMode="decimal" defaultValue={l[k] === null ? "" : String(l[k])}
                              onChange={(e) => set("line_items", data.line_items.map((x, j) => (j === i ? { ...x, [k]: e.target.value.trim() === "" ? null : Number(e.target.value.replace(/[^\d.-]/g, "")) } : x)))} />
                          </td>
                        ))}
                      </tr>
                    ))}
                    {!data.line_items.length && <tr><td colSpan={4} className="muted">No line items on this document.</td></tr>}
                  </tbody>
                </table>
                {issueFor("line_items").map((i, n) => <small key={n} className="why">{i.message}</small>)}
              </div>
            </fieldset>

            {doc.paid_by && (
              <p className="small" style={{ display: "flex", gap: 6, alignItems: "center", margin: "14px 0 0" }}>
                <Landmark size={14} aria-hidden /> Paid by <b>{doc.paid_by}</b>
              </p>
            )}

            <div className="review-actions">
              {doc.status === "exported" ? (
                <span className="muted">Exported. Approved by {doc.approved_by}.</span>
              ) : doc.status === "approved" ? (
                <>
                  <span className="muted">Approved by {doc.approved_by}</span>
                  <button className="btn" disabled={saving} onClick={() => start(() => reopen(doc.id))}>Reopen</button>
                </>
              ) : (
                <>
                  <button className="btn primary" disabled={saving} onClick={() => act(true)}>
                    {issues.length ? `Approve with ${issues.length} open issue${issues.length > 1 ? "s" : ""}` : doc.next ? "Approve and next" : "Approve"}
                  </button>
                  <button className="btn" disabled={saving} onClick={() => act(false)}>Save changes</button>
                </>
              )}
              {doc.status !== "exported" && (
                <button className="btn danger" disabled={saving} onClick={() => start(async () => (await discardDocument(doc.id), router.push(`/c/${doc.client}/documents`)))}>
                  {doc.duplicate_of ? "Discard duplicate" : "Discard"}
                </button>
              )}
            </div>
            {doc.model && <p className="muted small" style={{ margin: "10px 0 0" }}>Read by {doc.model} in {((doc.ms ?? 0) / 1000).toFixed(1)} s.</p>}
          </>
        )}
      </div>
    </div>
  );
}

function Meter({ value, low }: { value: number; low: number }) {
  const pct = Math.round(value * 100);
  return (
    <span className={`meter ${value < low ? "low" : ""}`} title={`${pct}% sure`}>
      <i><b style={{ width: `${pct}%` }} /></i>
      <em>{pct}%</em>
    </span>
  );
}
