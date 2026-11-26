import Link from "next/link";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { DeskBooking, Reschedule } from "@/components/booking-form";
import { ws, today as getToday } from "@/lib/session";
import { when } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Book({ searchParams }: { searchParams: Promise<{ date?: string; reschedule?: string }> }) {
  const sp = await searchParams;
  const w = await ws();
  const today = await getToday();
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) && sp.date >= today ? sp.date : today;
  if (sp.reschedule) {
    const [a] = await sql`select a.*, p.name as patient, s.name as service from fernhill.appointments a join fernhill.patients p on p.ws = a.ws and p.id = a.patient_id
      join fernhill.services s on s.ws = a.ws and s.id = a.service_id where a.ws = ${w} and a.id = ${Number(sp.reschedule) || 0} and a.status = 'booked'`;
    if (a)
      return (
        <Shell title={<><Link href={`/schedule?date=${date}&a=${a.id}`}>Schedule</Link> / Reschedule</>}>
          <Reschedule id={Number(a.id)} service={a.service_id} clinician={a.clinician_id} label={`${a.patient}, ${a.service} (${when(a.starts_at)})`} date={date} today={today} />
        </Shell>
      );
  }
  const [services, clinicians, patients] = await Promise.all([
    sql`select * from fernhill.services where ws = ${w} order by minutes desc`,
    sql`select id, name, title from fernhill.clinicians where ws = ${w} order by name`,
    sql`select id, name, phone, to_char(dob, 'Mon DD, YYYY') as dob from fernhill.patients where ws = ${w} order by name`,
  ]);
  return (
    <Shell title={<><Link href="/schedule">Schedule</Link> / Book an appointment</>}>
      <DeskBooking services={services as never} clinicians={clinicians as never} patients={patients as never} date={date} today={today} />
    </Shell>
  );
}
