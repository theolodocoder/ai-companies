import { NextResponse, type NextRequest } from "next/server";
import { workspaceProxy } from "@ai/core/proxy";

// Clients only see their portal; the firm uses the console.
export function proxy(req: NextRequest) {
  const role = req.cookies.get("role")?.value;
  const path = req.nextUrl.pathname;
  if (role === "client" && path !== "/" && !path.startsWith("/portal") && !path.startsWith("/api")) return NextResponse.redirect(new URL("/portal", req.url));
  if (role !== "client" && path.startsWith("/portal")) return NextResponse.redirect(new URL("/clients", req.url));
  return workspaceProxy(req);
}
export const config = { matcher: ["/((?!_next|api/inbound|icon.svg|favicon.ico|samples).*)"] };
