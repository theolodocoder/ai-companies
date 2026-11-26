// Local MCP server over stdio, for Claude Desktop's classic config. Same tools as the hosted endpoint.
// Usage: FERNHILL_WORKSPACE=<uuid from the web page> npm run mcp:stdio -w clinic
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { sql } from "@ai/core/db";
import { buildServer } from "./lib/mcp.ts";

const ws = process.env.FERNHILL_WORKSPACE || "00000000-0000-0000-0000-0000000000aa";
await sql`select fernhill.ensure_workspace(${ws})`;
await buildServer(ws, "Claude Desktop (local)").connect(new StdioServerTransport());
