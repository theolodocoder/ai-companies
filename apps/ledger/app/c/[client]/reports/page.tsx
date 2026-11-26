import { notFound } from "next/navigation";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { ws } from "@/lib/session";
import { SpendReport } from "@/components/spend-report";

export const dynamic = "force-dynamic";

export default async function Reports({ params }: { params: Promise<{ client: string }> }) {
  const { client } = await params;
  const [c] = await sql`select name from tallyhouse.clients where ws = ${await ws()} and id = ${client}`;
  if (!c) notFound();
  return (
    <Shell title={`${c.name}: reports`} client={client}>
      <SpendReport client={client} />
    </Shell>
  );
}
