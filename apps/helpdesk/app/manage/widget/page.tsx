import { headers } from "next/headers";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { WidgetSettings, CopyCode } from "@/components/widget-settings";
import { ws } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function WidgetPage() {
  const w = await ws();
  const [s] = await sql`select assistant_name, widget_greeting from larkspur.workspaces where id = ${w}`;
  const [c] = await sql`select count(*)::int as n from larkspur.questions where ws = ${w} and channel = 'widget'`;
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const code = `<script src="${origin}/embed.js" data-key="${w}" async></script>`;
  return (
    <Shell title="Website widget">
      <div className="grid2" style={{ gridTemplateColumns: "minmax(0, 1fr) 400px", alignItems: "start" }}>
        <div className="stack">
          <div className="card card-b" style={{ paddingTop: 16 }}>
            <b style={{ display: "block", marginBottom: 4 }}>Add the assistant to your website</b>
            <p className="muted small" style={{ margin: "0 0 12px" }}>
              Paste this before the closing body tag on any page. Prospective and current residents get the same cited answers as the portal, using only documents
              visible to residents. {c.n} questions have come in from the widget so far.
            </p>
            <CopyCode code={code} />
          </div>
          <div className="card card-b" style={{ paddingTop: 16 }}>
            <b style={{ display: "block", marginBottom: 12 }}>Appearance</b>
            <WidgetSettings name={s.assistant_name} greeting={s.widget_greeting} />
          </div>
        </div>
        <div className="card" style={{ overflow: "hidden", height: 600 }}>
          <iframe src={`/widget?key=${w}`} title="Widget preview" style={{ width: "100%", height: "100%", border: 0 }} />
        </div>
      </div>
    </Shell>
  );
}
