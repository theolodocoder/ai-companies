"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteDocument } from "@/lib/knowledge-actions";

export function DeleteDoc({ id, back }: { id: string; back?: string }) {
  const [sure, setSure] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  if (!sure)
    return (
      <button className="btn sm danger" onClick={() => setSure(true)}>
        Delete
      </button>
    );
  return (
    <span className="row-actions">
      <button
        className="btn sm danger"
        disabled={pending}
        onClick={() =>
          start(async () => {
            await deleteDocument(id);
            if (back) router.push(back);
          })
        }
      >
        {pending ? "Deleting" : "Delete for good"}
      </button>
      <button className="btn sm ghost" onClick={() => setSure(false)}>
        Keep
      </button>
    </span>
  );
}
