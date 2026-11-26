export const TZ = "America/Los_Angeles";
export const clock = (m: number) => `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, "0")} ${m < 720 ? "am" : "pm"}`;
export const when = (d: Date | string) => new Date(d).toLocaleString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
export const day = (d: Date | string) => new Date(d).toLocaleDateString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" });
export const dayTitle = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
export const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
export const STATUS: Record<string, [string, string]> = { booked: ["Booked", "p-blue"], arrived: ["Arrived", "p-amber"], completed: ["Completed", "p-green"], no_show: ["No-show", "p-red"], cancelled: ["Cancelled", "p-grey"] };
export const CHANNEL: Record<string, string> = { front_desk: "Front desk", online: "Online booking", assistant: "AI assistant" };
