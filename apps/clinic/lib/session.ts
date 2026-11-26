import { cache } from "react";
import { sql } from "@ai/core/db";
import { workspaceId } from "@ai/core/workspace";

export const STAFF = { name: "Alex Lee", detail: "Front desk, Pearl District" };

export const ws = cache(async () => {
  const id = await workspaceId();
  await sql`select fernhill.ensure_workspace(${id})`;
  return id;
});

export const today = async () => (await sql`select to_char(now() at time zone 'America/Los_Angeles', 'YYYY-MM-DD') as d`)[0].d as string;
