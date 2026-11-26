const TZ = { timeZone: "America/New_York" } as const;
export const usd = (n: number | string | null) => (n === null ? "" : Number(n).toLocaleString("en-US", { style: "currency", currency: "USD" }));
export const time = (d: Date | string) => new Date(d).toLocaleTimeString("en-US", { ...TZ, hour: "numeric", minute: "2-digit" });
export const when = (d: Date | string) => new Date(d).toLocaleString("en-US", { ...TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
export const day = (d: Date | string) => new Date(d).toLocaleDateString("en-US", { ...TZ, weekday: "short", month: "short", day: "numeric" });
export const dayYear = (d: Date | string) => new Date(d).toLocaleDateString("en-US", { ...TZ, month: "short", day: "numeric", year: "numeric" });
export const ago = (d: Date | string) => {
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
};
export const SHIP: Record<string, [string, string]> = {
  booked: ["Booked", "p-grey"], picked_up: ["Picked up", "p-blue"], in_transit: ["In transit", "p-blue"], delayed: ["Delayed", "p-amber"],
  out_for_delivery: ["Out for delivery", "p-violet"], delivered: ["Delivered", "p-green"], exception: ["Exception", "p-red"],
};
export const CONV: Record<string, [string, string]> = { open: ["Open", "p-blue"], needs_approval: ["Needs approval", "p-amber"], done: ["Done", "p-green"] };
export const CLAIM: Record<string, [string, string]> = { open: ["Open", "p-blue"], investigating: ["Investigating", "p-amber"], approved: ["Approved", "p-green"], denied: ["Denied", "p-grey"], paid: ["Paid", "p-green"] };
export const QUOTE: Record<string, [string, string]> = { draft: ["Draft", "p-grey"], sent: ["Sent", "p-blue"], won: ["Won", "p-green"], lost: ["Lost", "p-grey"] };
export const initials = (s: string) => s.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
