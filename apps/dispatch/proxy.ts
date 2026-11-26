import { NextResponse, type NextRequest } from "next/server";
import { workspaceProxy } from "@ai/core/proxy";

// Customers only see the portal; ops staff use the console.
export function proxy(req: NextRequest) {
  const role = req.cookies.get("role")?.value;
  const path = req.nextUrl.pathname;
  if (role === "customer" && path !== "/" && !path.startsWith("/portal") && !path.startsWith("/api")) return NextResponse.redirect(new URL("/portal", req.url));
  if (role !== "customer" && path.startsWith("/portal")) return NextResponse.redirect(new URL("/inbox", req.url));
  return workspaceProxy(req);
}
export const config = { matcher: ["/((?!_next|api/inbound|icon.svg|favicon.ico).*)"] };
