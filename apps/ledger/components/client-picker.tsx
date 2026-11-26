"use client";

import { useRouter, usePathname } from "next/navigation";

export function ClientPicker({ clients, current }: { clients: { id: string; name: string }[]; current: string | null }) {
  const router = useRouter();
  const path = usePathname();
  return (
    <label className="client-pick">
      <small>Client</small>
      <select
        value={current ?? ""}
        onChange={(e) => {
          const section = path.match(/^\/c\/[^/]+\/([^/]+)/)?.[1] ?? "documents";
          router.push(`/c/${e.target.value}/${section}`);
        }}
      >
        {!current && <option value="">Choose a client</option>}
        {clients.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </label>
  );
}
