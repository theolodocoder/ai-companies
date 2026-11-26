import { Shell } from "@/components/shell";
import { NewRequestForm } from "@/components/new-request";

export default function NewRequest() {
  return (
    <Shell title={<><a href="/resident/maintenance">Maintenance</a> / New request</>}>
      <div className="grid2" style={{ gridTemplateColumns: "minmax(0, 1.3fr) minmax(0, 1fr)", alignItems: "start" }}>
        <div className="card card-b" style={{ paddingTop: 18 }}>
          <NewRequestForm />
        </div>
        <div className="stack">
          <div className="emergency">
            <b>Emergency? Call (555) 014-2290</b>
            <span>Active leaks, no heat below 50°F, no water, a gas smell, sewage backup, a broken exterior lock or total power loss. For gas or fire, leave the building and call 911 first.</span>
          </div>
          <div className="card card-b" style={{ paddingTop: 16 }}>
            <b style={{ display: "block", marginBottom: 6 }}>What happens next</b>
            <p className="muted small" style={{ margin: 0 }}>
              We check how urgent it is against our maintenance policy and tell you right away, with anything safe you can do in the meantime. Emergencies get a technician within 4 hours, urgent issues within 24 hours, and routine requests within 5 business days.
            </p>
          </div>
        </div>
      </div>
    </Shell>
  );
}
