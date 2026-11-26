import { sql } from "@ai/core/db";
import { PORTAL_CLIENT, role, ws } from "@/lib/session";

/** The original file, for the review preview. Sandboxed so an uploaded file can never run script on this site. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const w = await ws();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return new Response("Not found", { status: 404 });
  const [d] = await sql`select f.bytes, f.mime, d.client_id, d.filename from tallyhouse.documents d join tallyhouse.files f on f.sha = d.file_sha where d.ws = ${w} and d.id = ${id}`;
  if (!d || ((await role()) === "client" && d.client_id !== PORTAL_CLIENT)) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(d.bytes), {
    headers: {
      "content-type": d.mime,
      "content-disposition": `inline; filename="${String(d.filename).replace(/[^\w.-]/g, "_")}"`,
      "cache-control": "private, max-age=3600",
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox",
    },
  });
}
