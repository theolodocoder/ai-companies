import { NextResponse, type NextRequest } from "next/server";

// Shared Next.js proxy (middleware): gives every visitor a workspace cookie on first load.
export function workspaceProxy(req: NextRequest) {
  if (req.cookies.get("ws")) return NextResponse.next();
  const id = crypto.randomUUID();
  req.cookies.set("ws", id);
  const res = NextResponse.next({ request: { headers: req.headers } });
  res.cookies.set("ws", id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 7, path: "/" });
  return res;
}
