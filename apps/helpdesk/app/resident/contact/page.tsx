import { Phone, Clock, MapPin } from "lucide-react";
import { Shell } from "@/components/shell";
import { CONTACTS } from "@/lib/contacts";

export default function Contact() {
  return (
    <Shell title="Contact the office">
      <div className="grid2" style={{ maxWidth: 900 }}>
        {Object.values(CONTACTS).map((c) => (
          <div key={c.team} className="card card-b" style={{ paddingTop: 16, display: "grid", gap: 6 }}>
            <b>{c.team}</b>
            <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <Phone size={15} aria-hidden /> {c.phone}
            </span>
            <span className="muted small" style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <Clock size={14} aria-hidden /> {c.when}
            </span>
          </div>
        ))}
        <div className="card card-b" style={{ paddingTop: 16, display: "grid", gap: 6 }}>
          <b>Leasing office</b>
          <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <MapPin size={15} aria-hidden /> 410 Larkspur Row, ground floor
          </span>
          <span className="muted small">Mon to Fri 9 am to 6 pm, Sat 10 am to 4 pm. Closed Sundays and public holidays.</span>
        </div>
      </div>
    </Shell>
  );
}
