"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { PERSONA, type Role } from "./session";

export async function switchRole(r: Role) {
  (await cookies()).set("role", r, { path: "/", sameSite: "lax", httpOnly: true, maxAge: 60 * 60 * 24 * 7 });
  redirect(PERSONA[r].home);
}

import { sql } from "@ai/core/db";
import { ws } from "./session";

export async function rateAnswer(id: number, feedback: "helpful" | "wrong" | null) {
  await sql`update larkspur.questions set feedback = ${feedback} where ws = ${await ws()} and id = ${id}`;
}
