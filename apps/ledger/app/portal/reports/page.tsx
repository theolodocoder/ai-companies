import { Shell } from "@/components/shell";
import { SpendReport } from "@/components/spend-report";
import { PORTAL_CLIENT } from "@/lib/session";

export const dynamic = "force-dynamic";

export default function PortalReports() {
  return (
    <Shell title="Spending">
      <SpendReport client={PORTAL_CLIENT} />
    </Shell>
  );
}
