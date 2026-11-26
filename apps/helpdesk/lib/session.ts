import { cookies } from "next/headers";
import { cache } from "react";
import { sql } from "@ai/core/db";
import { workspaceId } from "@ai/core/workspace";

export type Role = "resident" | "owner" | "manager";
export const PERSONA: Record<Role, { id: string; name: string; initials: string; detail: string; home: string }> = {
  resident: { id: "R-MAYA", name: "Maya Ortiz", initials: "MO", detail: "Resident, Apt 4C", home: "/resident" },
  owner: { id: "O-1", name: "Daniel Reyes", initials: "DR", detail: "Owner, 2 properties", home: "/owner" },
  manager: { id: "S-1", name: "Alex Morgan", initials: "AM", detail: "Property manager", home: "/manage" },
};

export async function role(): Promise<Role> {
  const r = (await cookies()).get("role")?.value;
  return r === "owner" || r === "manager" ? r : "resident";
}

/** The visitor's workspace, created from the template on first use. Cached per request. */
export const ws = cache(async () => {
  const id = await workspaceId();
  await sql`select larkspur.ensure_workspace(${id})`;
  return id;
});
