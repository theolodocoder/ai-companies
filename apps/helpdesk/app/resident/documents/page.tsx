import { Shell } from "@/components/shell";
import { DocList } from "@/components/docs";
import { ws } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function Documents() {
  return (
    <Shell title="Lease and documents">
      <div style={{ maxWidth: 820 }}>
        <DocList ws={await ws()} audience="tenant" base="/resident/documents" />
      </div>
    </Shell>
  );
}
