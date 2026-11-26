import Link from "next/link";
import { sql } from "@ai/core/db";
import { Fern } from "@/components/shell";
import { BookPage } from "@/components/book-page";
import { ws, today } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Book online" };

/** The clinic's public booking page: what a patient sees on fernhill's website. */
export default async function Book() {
  const w = await ws();
  const [services, clinicians] = await Promise.all([
    sql`select * from fernhill.services where ws = ${w} order by array_position(array['initial','followup','postop','needling','massage','telehealth'], id)`,
    sql`select id, name, title from fernhill.clinicians where ws = ${w} order by name`,
  ]);
  return (
    <div className="public">
      <header className="public-top">
        <div>
          <Fern size={32} />
          <span>
            <b style={{ fontFamily: "var(--font-display)", fontSize: 19, display: "block", lineHeight: 1.1 }}>Fernhill Physiotherapy</b>
            <span className="muted small">412 NW 11th Ave, Portland. (503) 555-0150</span>
          </span>
          <span className="test" style={{ marginLeft: "auto" }}>Test data</span>
          <Link className="btn sm ghost" href="/schedule">Front desk view</Link>
        </div>
      </header>
      <BookPage services={services as never} clinicians={clinicians as never} today={await today()} />
      <p className="muted small" style={{ textAlign: "center", padding: "0 16px 24px" }}>Fernhill Physiotherapy is a fictional clinic. Portfolio project by Promise Okafor, with sample data.</p>
    </div>
  );
}
