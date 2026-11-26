import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { sql } from "@ai/core/db";
import { BusyError } from "@ai/core/gemini";
import { spend } from "@ai/core/limit";
import { isUuid } from "@ai/core/workspace";
import { buildServer } from "@/lib/mcp";

export const maxDuration = 30;

/** Names the caller in the activity feed. */
function clientName(req: Request) {
  const explicit = req.headers.get("x-mcp-client");
  if (explicit) return explicit.slice(0, 40);
  const ua = req.headers.get("user-agent") ?? "";
  if (/claude/i.test(ua)) return "Claude";
  if (/cursor/i.test(ua)) return "Cursor";
  return "MCP client";
}

// Stateless Streamable HTTP: a fresh server per request, so it runs on serverless without sticky sessions.
async function handle(req: Request, { params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  if (!isUuid(ws)) return Response.json({ error: "Unknown workspace" }, { status: 404 });
  const [exists] = await sql`select 1 from fernhill.workspaces where id = ${ws}`;
  if (!exists) return Response.json({ error: "Unknown workspace. Open the Fernhill front desk page to get your MCP URL." }, { status: 404 });
  try {
    await spend({ app: `fernhill-mcp:${ws}`, perVisitor: 150, windowMinutes: 10, perDay: 3000 });
  } catch (e) {
    if (e instanceof BusyError) return Response.json({ jsonrpc: "2.0", error: { code: -32000, message: "Too many requests. Try again in a few minutes." }, id: null }, { status: 429 });
    throw e;
  }
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  const server = buildServer(ws, clientName(req));
  await server.connect(transport);
  return transport.handleRequest(req);
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;
