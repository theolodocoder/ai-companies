import { cookies } from "next/headers";
import { cache } from "react";
import { sql } from "@ai/core/db";
import { workspaceId } from "@ai/core/workspace";

export type Role = "ops" | "customer";
export const PERSONA: Record<Role, { name: string; initials: string; detail: string; home: string }> = {
  ops: { name: "Jordan Kim", initials: "JK", detail: "Dispatcher, Columbus", home: "/inbox" },
  customer: { name: "Dana Whitfield", initials: "DW", detail: "Brightwell Home Goods", home: "/portal" },
};
export const PORTAL_CUSTOMER = { id: "C-1042", email: "dana.whitfield@brightwellhome.example", name: "Dana Whitfield", company: "Brightwell Home Goods" };

export async function role(): Promise<Role> {
  return (await cookies()).get("role")?.value === "customer" ? "customer" : "ops";
}

export const ws = cache(async () => {
  const id = await workspaceId();
  await sql`select kestrel.ensure_workspace(${id})`;
  return id;
});
