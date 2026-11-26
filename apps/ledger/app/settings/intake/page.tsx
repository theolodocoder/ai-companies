import { headers } from "next/headers";
import { Shell } from "@/components/shell";
import { clients, ws } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function Intake() {
  const w = await ws();
  const list = await clients();
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  return (
    <Shell title="Email intake">
      <div className="stack" style={{ maxWidth: 900 }}>
        <div className="card card-b" style={{ paddingTop: 16 }}>
          <b style={{ display: "block", marginBottom: 4 }}>Bills by email</b>
          <p className="muted small" style={{ margin: 0 }}>
            Give each client a forwarding address in your email provider (Postmark, Mailgun or SendGrid inbound) and point it at that client&apos;s webhook below. Every PDF or photo attached becomes a document, is read and checked within seconds, and the email provider gets an answer straight away.
          </p>
        </div>
        <div className="card table-card">
          <table className="t">
            <thead><tr><th>Client</th><th>Webhook</th></tr></thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id}><td className="nowrap">{c.name}</td><td><code style={{ fontSize: 12, wordBreak: "break-all" }}>{`${origin}/api/inbound?key=${w}&client=${c.id}`}</code></td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card card-b" style={{ paddingTop: 16 }}>
          <b style={{ display: "block", marginBottom: 8 }}>Try it from a terminal</b>
          <pre style={{ margin: 0, padding: 12, background: "var(--bg)", borderRadius: 6, fontSize: 12, whiteSpace: "pre-wrap", wordBreak: "break-all" }}>{`curl -X POST '${origin}/api/inbound?key=${w}&client=GFD' \\
  -H 'content-type: application/json' \\
  -d "{\\"from\\":\\"ap@greenleafdental.example\\",\\"attachments\\":[{\\"name\\":\\"bill.pdf\\",\\"content\\":\\"$(base64 -i bill.pdf)\\"}]}"`}</pre>
        </div>
      </div>
    </Shell>
  );
}
