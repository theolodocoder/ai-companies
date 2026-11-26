import { sql } from "@ai/core/db";
import { workspaceId } from "@ai/core/workspace";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const ws = await workspaceId();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return new Response("Not found", { status: 404 });
  const [d] = await sql`select bytes, mime from tallyhouse.documents where ws = ${ws} and id = ${id}`;
  if (!d) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(d.bytes), {
    headers: { "content-type": d.mime, "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff", "content-security-policy": "sandbox" },
  });
}
