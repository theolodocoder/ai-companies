import type { NextRequest } from "next/server";
import { workspaceProxy } from "@ai/core/proxy";

export function proxy(req: NextRequest) {
  return workspaceProxy(req);
}
export const config = { matcher: ["/((?!_next|widget|embed.js|api/widget|icon.svg|favicon.ico).*)"] };
