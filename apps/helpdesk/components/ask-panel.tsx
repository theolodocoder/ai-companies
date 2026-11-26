"use client";

import { Ask } from "./ask";

export const STARTERS = {
  tenant: ["If I pay rent on the 4th, is it late?", "Can I get a 90 lb dog?", "My kitchen sink is leaking. What do I do?", "How long until I get my deposit back?"],
  owner: ["When do I get paid each month?", "Do you need my approval for a $1,200 repair?", "What does it cost to end the agreement early?", "What income do tenants need to qualify?"],
};

export function AskPanel({ audience, page, initial }: { audience: "tenant" | "owner"; page?: boolean; initial?: string }) {
  return (
    <Ask
      variant={page ? "page" : "panel"}
      title="Ask Larkspur"
      subtitle={audience === "owner" ? "Answers from your management agreement" : "Answers from your lease and building policies"}
      starters={STARTERS[audience]}
      placeholder={audience === "owner" ? "Ask about fees, payouts or repairs" : "Ask about rent, repairs, pets or moving out"}
      docBase={audience === "owner" ? "/owner/documents" : "/resident/documents"}
      initial={initial}
    />
  );
}
