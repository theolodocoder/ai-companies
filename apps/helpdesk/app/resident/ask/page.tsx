import { Shell } from "@/components/shell";
import { AskPanel } from "@/components/ask-panel";

export default async function AskPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  return (
    <Shell title="Ask Larkspur" flush>
      <AskPanel audience="tenant" page initial={q?.slice(0, 500)} />
    </Shell>
  );
}
