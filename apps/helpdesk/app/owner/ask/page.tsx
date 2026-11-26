import { Shell } from "@/components/shell";
import { AskPanel } from "@/components/ask-panel";

export default async function OwnerAsk({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  return (
    <Shell title="Ask Larkspur" flush>
      <AskPanel audience="owner" page initial={q?.slice(0, 500)} />
    </Shell>
  );
}
