import { redirect } from "next/navigation";
import { PERSONA, role } from "@/lib/session";

export default async function Root() {
  redirect(PERSONA[await role()].home);
}
