import { Shell } from "@/components/shell";
import { DocView } from "@/components/docs";
import { ws } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function KnowledgeDoc({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ clause?: string; q?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  return (
    <Shell title={<><a href="/manage/knowledge">Knowledge base</a> / Document</>}>
      <DocView ws={await ws()} id={id} clause={sp.clause} quote={sp.q} />
    </Shell>
  );
}
