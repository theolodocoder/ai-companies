import { headers } from "next/headers";
import { sql } from "@ai/core/db";
import { workspaceId } from "@ai/core/workspace";
import { TZ } from "@/lib/clinic";
import { FrontDesk, type Appt, type Clin, type LogRow } from "./front-desk";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const ws = await workspaceId();
  await sql`select fernhill.ensure_workspace(${ws})`;
  const [{ today }] = await sql`select to_char(now() at time zone ${TZ}, 'YYYY-MM-DD') as today`;
  const q = (await searchParams).date;
  const date = q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : today;
  const [clinicians, appts, log, [{ dow }]] = await Promise.all([
    sql`select id, name, title, focus, days, start_hour, end_hour from fernhill.clinicians where ws = ${ws} order by array_position(array['hruiz','tlind','mtana','jpier'], id)`,
    sql`select a.id, a.clinician_id, a.booked_by, a.notes, p.name as patient, s.name as service,
          extract(hour from a.starts_at at time zone ${TZ}) * 60 + extract(minute from a.starts_at at time zone ${TZ}) as start_min,
          extract(epoch from a.ends_at - a.starts_at) / 60 as minutes, a.updated_at
        from fernhill.appointments a
        join fernhill.patients p on p.ws = a.ws and p.id = a.patient_id
        join fernhill.services s on s.ws = a.ws and s.id = a.service_id
        where a.ws = ${ws} and a.status = 'booked' and (a.starts_at at time zone ${TZ})::date = ${date}::date order by a.starts_at`,
    sql`select id, at, client, tool, ok, summary from fernhill.mcp_log where ws = ${ws} order by id desc limit 30`,
    sql`select extract(isodow from ${date}::date)::int as dow`,
  ]);
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  return (
    <FrontDesk
      key={date}
      date={date}
      today={today}
      dow={dow}
      mcpUrl={`${origin}/mcp/${ws}`}
      clinicians={clinicians as unknown as Clin[]}
      appts={appts.map((a) => ({ ...a, id: Number(a.id), start_min: Number(a.start_min), minutes: Number(a.minutes), updated_at: new Date(a.updated_at).toISOString() })) as unknown as Appt[]}
      log={log.map((l) => ({ ...l, id: Number(l.id), at: new Date(l.at).toISOString() })) as unknown as LogRow[]}
    />
  );
}
