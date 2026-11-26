import { cookies } from "next/headers";
import { cache } from "react";
import { sql } from "@ai/core/db";
import { workspaceId } from "@ai/core/workspace";

export type Role = "firm" | "client";
export const PERSONA: Record<Role, { name: string; initials: string; detail: string; home: string }> = {
  firm: { name: "Sam Whitaker", initials: "SW", detail: "Bookkeeper, Tallyhouse", home: "/clients" },
  client: { name: "Dr. Nina Patel", initials: "NP", detail: "Greenleaf Family Dental", home: "/portal" },
};
/** The client the portal persona belongs to. */
export const PORTAL_CLIENT = "GFD";

export async function role(): Promise<Role> {
  return (await cookies()).get("role")?.value === "client" ? "client" : "firm";
}

export const ws = cache(async () => {
  const id = await workspaceId();
  await sql`select tallyhouse.ensure_workspace(${id})`;
  return id;
});

export const clients = cache(async () => sql<{ id: string; name: string }[]>`select id, name from tallyhouse.clients where ws = ${await ws()} order by name`);
