export const money = (n: number | string | null | undefined, cur?: string | null) =>
  n === null || n === undefined || n === "" ? "" : Number(n).toLocaleString("en-US", { style: "currency", currency: cur && /^[A-Z]{3}$/.test(cur) ? cur : "USD" });
export const date = (s: string | Date | null | undefined) => (s ? new Date(typeof s === "string" && s.length === 10 ? `${s}T12:00:00Z` : s).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "");
export const when = (d: string | Date) => new Date(d).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles" });
export const initials = (s: string | null | undefined) => (s ?? "?").replace(/[^A-Za-z ]/g, "").split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
export const DOC: Record<string, [string, string]> = {
  queued: ["Queued", "p-grey"], processing: ["Reading", "p-grey"], needs_review: ["Needs review", "p-amber"], approved: ["Ready to export", "p-green"], exported: ["Exported", "p-blue"], failed: ["Couldn't read", "p-red"],
};
export const TX: Record<string, [string, string]> = { unmatched: ["No receipt", "p-amber"], requested: ["Asked client", "p-violet"], matched: ["Matched", "p-green"], ignored: ["No receipt needed", "p-grey"] };
