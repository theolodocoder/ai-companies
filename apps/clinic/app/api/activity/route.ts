import { sql } from "@ai/core/db";
import { workspaceId } from "@ai/core/workspace";

/** New MCP calls since ?after=<id>, polled by the front desk page. */
export async function GET(req: Request) {
  const ws = await workspaceId();
  const after = Number(new URL(req.url).searchParams.get("after")) || 0;
  const rows = await sql`select id, at, client, tool, ok, summary from fernhill.mcp_log where ws = ${ws} and id > ${after} order by id desc limit 30`;
  return Response.json(rows.map((r) => ({ ...r, id: Number(r.id) })), { headers: { "cache-control": "no-store" } });
}
