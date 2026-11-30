export const usd = (n: number | string) => Number(n).toLocaleString("en-US", { style: "currency", currency: "USD" });
const TZ = "America/Los_Angeles";
export const day = (d: Date | string) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
export const dayYear = (d: Date | string) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
export const when = (d: Date | string) => new Date(d).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: TZ });
export const ago = (d: Date | string) => {
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 60 * 24) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} days ago`;
};
export const CATEGORY: Record<string, string> = { plumbing: "Plumbing", electrical: "Electrical", heating_cooling: "Heating and cooling", appliance: "Appliance", pest: "Pests", locks_access: "Locks and access", structural: "Doors, windows, walls", other: "Other" };
export const STATUS: Record<string, [string, string]> = { new: ["New", "p-blue"], scheduled: ["Scheduled", "p-violet"], in_progress: ["In progress", "p-amber"], waiting_parts: ["Waiting on parts", "p-amber"], done: ["Done", "p-green"], cancelled: ["Cancelled", "p-grey"] };
export const URGENCY: Record<string, [string, string]> = { emergency: ["Emergency", "p-red"], urgent: ["Urgent", "p-amber"], routine: ["Routine", "p-grey"] };
/** "due in 3 h" or "5 h overdue", for response deadlines. */
export const deadline = (d: Date | string | null) => {
  if (!d) return "No deadline";
  const m = Math.round((new Date(d).getTime() - Date.now()) / 60000);
  const span = (x: number) => (x < 60 ? `${x} min` : x < 1440 ? `${Math.round(x / 60)} h` : `${Math.round(x / 1440)} day${Math.round(x / 1440) === 1 ? "" : "s"}`);
  return m >= 0 ? `due in ${span(m)}` : `${span(-m)} overdue`;
};
