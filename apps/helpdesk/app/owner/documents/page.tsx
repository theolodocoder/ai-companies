import { Shell } from "@/components/shell";
import { DocList } from "@/components/docs";
import { ws } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function OwnerDocs() {
  return (
    <Shell title="Agreement and documents">
      <div style={{ maxWidth: 820 }}>
        <DocList ws={await ws()} audience="owner" base="/owner/documents" />
      </div>
    </Shell>
  );
}
