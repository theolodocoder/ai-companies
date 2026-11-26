import { headers } from "next/headers";
import { Shell } from "@/components/shell";
import { TestInbox } from "@/components/settings-forms";
import { ws } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function EmailIntake() {
  const w = await ws();
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const url = `${origin}/api/inbound?key=${w}`;
  return (
    <Shell title="Email intake">
      <div className="grid2" style={{ alignItems: "start" }}>
        <div className="stack">
          <div className="card card-b" style={{ paddingTop: 16 }}>
            <b style={{ display: "block", marginBottom: 4 }}>Connect your ops mailbox</b>
            <p className="muted small" style={{ margin: "0 0 12px" }}>
              Point your email provider&apos;s inbound webhook (Postmark, Mailgun or SendGrid), or a Gmail forwarding rule through any of them, at this address. Each email becomes a thread here, linked to the customer and the load it mentions.
            </p>
            <pre>{url}</pre>
            <p className="muted small" style={{ margin: "12px 0 6px" }}>Or send one yourself:</p>
            <pre>{`curl -X POST '${url}' \\
  -H 'content-type: application/json' \\
  -d '{"from":"dana.whitfield@brightwellhome.example","name":"Dana Whitfield","subject":"ETA for PO 77131?","text":"Hi, when will PO 77131 get to Pittsburgh?"}'`}</pre>
          </div>
        </div>
        <div className="card card-b" style={{ paddingTop: 16 }}>
          <b style={{ display: "block", marginBottom: 4 }}>Test inbox</b>
          <p className="muted small" style={{ margin: "0 0 12px" }}>Deliver an email to this workspace as if it came from outside. Try a known customer, a new quote request, or someone who isn&apos;t a customer.</p>
          <TestInbox />
        </div>
      </div>
    </Shell>
  );
}
