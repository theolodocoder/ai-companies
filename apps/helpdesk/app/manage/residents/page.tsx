import Link from "next/link";
import { sql } from "@ai/core/db";
import { Shell } from "@/components/shell";
import { ws } from "@/lib/session";
import { usd, dayYear } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Residents({ searchParams }: { searchParams: Promise<{ q?: string; filter?: string; property?: string }> }) {
  const { q = "", filter = "all", property = "all" } = await searchParams;
  const w = await ws();
  const like = `%${q.trim().toLowerCase()}%`;
  const rows = await sql`select u.id as unit, u.label, pr.name as property, u.beds, u.rent::float, p.name, p.email, p.phone, l.ends, l.autopay,
      coalesce((select sum(amount) from larkspur.ledger g where g.ws = u.ws and g.resident_id = p.id and g.on_date < date_trunc('month', now())), 0)::float as past_due,
      coalesce((select sum(amount) from larkspur.ledger g where g.ws = u.ws and g.resident_id = p.id), 0)::float as balance
    from larkspur.units u join larkspur.properties pr on pr.ws = u.ws and pr.id = u.property_id
    left join larkspur.leases l on l.ws = u.ws and l.unit_id = u.id
    left join larkspur.people p on p.ws = u.ws and p.id = l.resident_id
    where u.ws = ${w} and (${property} = 'all' or u.property_id = ${property})
      and (${q} = '' or lower(coalesce(p.name, '')) like ${like} or lower(u.label) like ${like} or lower(coalesce(p.email, '')) like ${like})
    order by pr.name, u.id`;
  const shown = rows.filter((r) =>
    filter === "behind" ? r.past_due > 0 : filter === "vacant" ? !r.name : filter === "expiring" ? r.ends && new Date(r.ends).getTime() - Date.now() < 75 * 864e5 : true,
  );
  const link = (k: string, v: string) => `/manage/residents?${new URLSearchParams({ q, filter, property, [k]: v })}`;
  return (
    <Shell title="Residents and rent">
      <div className="page-head" style={{ flexWrap: "wrap" }}>
        <div className="seg">
          {[["all", "All units"], ["behind", "Past due"], ["expiring", "Lease ending soon"], ["vacant", "Vacant"]].map(([k, l]) => (
            <Link key={k} href={link("filter", k)} className={k === filter ? "on" : undefined}>
              {l}
            </Link>
          ))}
        </div>
        <div className="seg">
          {[["all", "All buildings"], ["LR", "410 Larkspur Row"], ["AC", "Alder Court"], ["FS", "88 Fenwick"]].map(([k, l]) => (
            <Link key={k} href={link("property", k)} className={k === property ? "on" : undefined}>
              {l}
            </Link>
          ))}
        </div>
        <form className="right" action="/manage/residents">
          <input type="hidden" name="filter" value={filter} />
          <input type="hidden" name="property" value={property} />
          <input className="search" style={{ background: "var(--surface)" }} name="q" defaultValue={q} placeholder="Name, unit or email" aria-label="Search residents" />
        </form>
      </div>
      <div className="card table-card">
        <table className="t">
          <thead>
            <tr>
              <th>Unit</th>
              <th>Resident</th>
              <th>Lease ends</th>
              <th className="r">Rent</th>
              <th>Autopay</th>
              <th className="r">Past due</th>
              <th className="r">Balance</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const soon = r.ends && new Date(r.ends).getTime() - Date.now() < 75 * 864e5;
              return (
                <tr key={r.unit}>
                  <td className="nowrap">
                    <b>{r.label}</b>
                    <small>
                      {r.property}, {r.beds ? `${r.beds} bed` : "studio"}
                    </small>
                  </td>
                  <td>
                    {r.name ?? <span className="pill p-grey">Vacant</span>}
                    {r.email && <small>{r.email}</small>}
                  </td>
                  <td className="nowrap">
                    {r.ends ? dayYear(r.ends) : ""}
                    {soon && <small style={{ color: "var(--amber)" }}>Send renewal offer</small>}
                  </td>
                  <td className="r">{usd(r.rent)}</td>
                  <td>{r.name ? (r.autopay ? <span className="pill p-green">On</span> : <span className="muted">Off</span>) : ""}</td>
                  <td className="r" style={{ color: r.past_due > 0 ? "var(--red)" : undefined }}>
                    {r.name ? (r.past_due > 0 ? usd(r.past_due) : "") : ""}
                  </td>
                  <td className="r">{r.name ? usd(r.balance) : ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!shown.length && <p className="empty">No units match.</p>}
      </div>
    </Shell>
  );
}
