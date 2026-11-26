import Link from "next/link";
import { Bot, Globe, Check, X, Plus } from "lucide-react";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { VisitActions, LiveRefresh } from "@/components/visit-actions";
import { ws, today as getToday } from "@/lib/session";
import { STATUS, CHANNEL, clock, dayTitle, addDays, when, usd } from "@/lib/format";

export const dynamic = "force-dynamic";
const OPEN = 8 * 60, CLOSE = 18 * 60, PX = 1.25;

export default async function Schedule({ searchParams }: { searchParams: Promise<{ date?: string; a?: string }> }) {
  const sp = await searchParams;
  const w = await ws();
  const today = await getToday();
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : today;
  const [clinicians, appts, [{ dow }]] = await Promise.all([
    sql`select * from fernhill.clinicians where ws = ${w} order by array_position(array['hruiz','tlind','mtana','jpier'], id)`,
    sql`select a.*, p.name as patient, s.name as service,
          extract(hour from a.starts_at at time zone 'America/Los_Angeles') * 60 + extract(minute from a.starts_at at time zone 'America/Los_Angeles') as start_min,
          extract(epoch from a.ends_at - a.starts_at) / 60 as minutes
        from fernhill.appointments a join fernhill.patients p on p.ws = a.ws and p.id = a.patient_id join fernhill.services s on s.ws = a.ws and s.id = a.service_id
        where a.ws = ${w} and a.status <> 'cancelled' and (a.starts_at at time zone 'America/Los_Angeles')::date = ${date}::date order by a.starts_at`,
    sql`select extract(isodow from ${date}::date)::int as dow`,
  ]);
  const sel = sp.a ? (await sql`select a.*, p.name as patient, p.phone, p.email, p.notes as patient_notes, s.name as service, c.name as clinician
      from fernhill.appointments a join fernhill.patients p on p.ws = a.ws and p.id = a.patient_id join fernhill.services s on s.ws = a.ws and s.id = a.service_id
      join fernhill.clinicians c on c.ws = a.ws and c.id = a.clinician_id where a.ws = ${w} and a.id = ${Number(sp.a) || 0}`)[0] : null;
  const offers = await sql`select wl.offer, p.name from fernhill.waitlist wl join fernhill.patients p on p.ws = wl.ws and p.id = wl.patient_id where wl.ws = ${w} and wl.status = 'offered' order by wl.id desc limit 3`;
  const counts = { booked: appts.length, done: appts.filter((a) => a.status === "completed").length, noshow: appts.filter((a) => a.status === "no_show").length, revenue: appts.filter((a) => a.status === "completed").reduce((s, a) => s + a.price_usd, 0) };
  const icon = (a: (typeof appts)[number]) => (a.channel === "assistant" ? <Bot size={12} aria-hidden /> : a.channel === "online" ? <Globe size={12} aria-hidden /> : a.status === "completed" ? <Check size={12} aria-hidden /> : a.status === "no_show" ? <X size={12} aria-hidden /> : null);

  return (
    <Shell
      title={dayTitle(date)}
      actions={
        <>
          <div className="pager">
            <Link className="btn sm" href={`/schedule?date=${addDays(date, -1)}`} aria-label="Previous day">‹</Link>
            <Link className="btn sm" href="/schedule" aria-disabled={date === today}>Today</Link>
            <Link className="btn sm" href={`/schedule?date=${addDays(date, 1)}`} aria-label="Next day">›</Link>
          </div>
          <Link className="btn primary" href={`/schedule/book?date=${date < today ? today : date}`}><Plus size={15} aria-hidden /> Book</Link>
        </>
      }
    >
      <LiveRefresh />
      <div className="sched">
        <section className="day" aria-label="Day schedule">
          <div className="board" style={{ ["--cols" as string]: clinicians.length }}>
            <div className="corner" />
            {clinicians.map((c) => (
              <div key={c.id} className={`who ${c.days.includes(dow) ? "" : "off"}`}>
                <b>{c.name}, {c.title}</b>
                <small>{c.days.includes(dow) ? c.focus : "Not in today"}</small>
              </div>
            ))}
            <div className="times" style={{ height: (CLOSE - OPEN) * PX }}>
              {Array.from({ length: (CLOSE - OPEN) / 60 + 1 }, (_, i) => (
                <span key={i} style={{ top: i * 60 * PX }}>{clock(OPEN + i * 60)}</span>
              ))}
            </div>
            {clinicians.map((c) => {
              const on = c.days.includes(dow);
              return (
                <div key={c.id} className={`lane ${on ? "" : "off"}`} style={{ height: (CLOSE - OPEN) * PX }}>
                  {on && (
                    <>
                      <div className="closed" style={{ top: 0, height: (c.start_hour * 60 - OPEN) * PX }} />
                      <div className="closed" style={{ top: (c.end_hour * 60 - OPEN) * PX, bottom: 0 }} />
                      <div className="lunch" style={{ top: (12 * 60 - OPEN) * PX, height: 60 * PX }}><span>Lunch</span></div>
                    </>
                  )}
                  {appts.filter((a) => a.clinician_id === c.id).map((a) => (
                    <Link key={a.id} href={`/schedule?date=${date}&a=${a.id}`}
                      className={`appt ${a.channel === "assistant" ? "ai" : ""} ${a.status === "completed" ? "done" : a.status === "no_show" ? "noshow" : a.status === "arrived" ? "arrived" : ""} ${Number(a.minutes) <= 30 ? "short" : ""} ${sel && Number(sel.id) === Number(a.id) ? "sel" : ""}`}
                      style={{ top: (Number(a.start_min) - OPEN) * PX, height: Number(a.minutes) * PX - 2 }} title={`${a.patient}, ${a.service}`}>
                      <b>{icon(a)}{a.patient}</b>
                      <span>{clock(Number(a.start_min))} {a.service}</span>
                    </Link>
                  ))}
                </div>
              );
            })}
          </div>
          <div className="legend">
            <span><i style={{ background: "var(--sage)", border: "1px solid var(--sage-ink)" }} />Booked</span>
            <span><i style={{ background: "#fff2d6" }} />Arrived</span>
            <span><i style={{ background: "#f1f0f3" }} />Completed</span>
            <span><i style={{ background: "#fdecea" }} />No-show</span>
            <span><i style={{ background: "var(--berry-soft)", border: "1px solid var(--berry)" }} />Booked by an AI assistant</span>
            <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}><Globe size={12} aria-hidden /> Booked online</span>
          </div>
        </section>

        <aside className="panel">
          {sel ? (
            <div className="card card-b" style={{ paddingTop: 16 }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 4 }}>
                <h2 style={{ margin: 0, fontSize: 18, fontFamily: "var(--font-display)" }}><Link href={`/patients/${sel.patient_id}`} style={{ color: "inherit" }}>{sel.patient}</Link></h2>
                <span className={`pill ${STATUS[sel.status][1]}`}>{STATUS[sel.status][0]}</span>
              </div>
              <p className="muted small" style={{ margin: "0 0 12px" }}>{sel.patient_id}, {sel.phone}{sel.email ? `, ${sel.email}` : ""}</p>
              <dl className="kv" style={{ marginBottom: 14 }}>
                <dt>Service</dt><dd>{sel.service}, {usd(sel.price_usd)}</dd>
                <dt>With</dt><dd>{sel.clinician}</dd>
                <dt>When</dt><dd>{when(sel.starts_at)}</dd>
                <dt>Booked by</dt><dd>{sel.booked_by} ({CHANNEL[sel.channel]})</dd>
                {sel.notes && (<><dt>Note</dt><dd>{sel.notes}</dd></>)}
                {sel.cancel_reason && (<><dt>Cancelled</dt><dd>{sel.cancel_reason}</dd></>)}
                {sel.patient_notes && (<><dt>Patient notes</dt><dd style={{ fontWeight: 400 }}>{sel.patient_notes}</dd></>)}
              </dl>
              <VisitActions key={`${sel.id}-${sel.status}`} id={Number(sel.id)} status={sel.status} rescheduleHref={`/schedule/book?reschedule=${sel.id}&date=${date}`} />
            </div>
          ) : (
            <div className="card card-b" style={{ paddingTop: 16 }}>
              <b style={{ display: "block", marginBottom: 10 }}>{date === today ? "Today" : "This day"}</b>
              <div className="grid2" style={{ gap: 10 }}>
                <div><b style={{ fontSize: 20 }}>{counts.booked}</b><div className="muted small">visits</div></div>
                <div><b style={{ fontSize: 20 }}>{counts.done}</b><div className="muted small">completed</div></div>
                <div><b style={{ fontSize: 20 }}>{counts.noshow}</b><div className="muted small">no-shows</div></div>
                <div><b style={{ fontSize: 20 }}>{usd(counts.revenue)}</b><div className="muted small">billed so far</div></div>
              </div>
              <p className="muted small" style={{ margin: "12px 0 0" }}>Pick an appointment to check a patient in, complete the visit, reschedule or cancel.</p>
            </div>
          )}
          {offers.length > 0 && (
            <div className="card card-b" style={{ paddingTop: 14 }}>
              <b style={{ display: "block", marginBottom: 8 }}>Waitlist offers out</b>
              {offers.map((o, i) => <p key={i} className="small" style={{ margin: "0 0 6px" }}><b>{o.name}</b>: {o.offer}</p>)}
              <Link className="small" href="/waitlist">Open waitlist</Link>
            </div>
          )}
        </aside>
      </div>
    </Shell>
  );
}
