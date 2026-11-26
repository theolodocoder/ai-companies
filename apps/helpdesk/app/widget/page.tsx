import { sql } from "@ai/core/db";
import { isUuid } from "@ai/core/workspace";
import { WidgetChat } from "./widget-chat";

export const dynamic = "force-dynamic";

/** The page the embed script loads in an iframe on a property manager's own website. */
export default async function Widget({ searchParams }: { searchParams: Promise<{ key?: string }> }) {
  const { key = "" } = await searchParams;
  const [w] = isUuid(key) ? await sql`select assistant_name, widget_greeting from larkspur.workspaces where id = ${key}` : [];
  if (!w) return <p style={{ padding: 20, fontFamily: "system-ui" }}>This widget isn&apos;t set up. Check the key in the embed code.</p>;
  return <WidgetChat widgetKey={key} name={w.assistant_name} greeting={w.widget_greeting} />;
}
