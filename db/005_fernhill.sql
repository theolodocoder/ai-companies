-- Fernhill Physiotherapy: clinic data exposed to AI assistants through an MCP server.
create schema if not exists fernhill;

create table fernhill.workspaces (
  id uuid primary key,
  created_at timestamptz not null default now(),
  -- What AI assistants connected over MCP may do. Enforced by the MCP server on every call.
  mcp_permissions jsonb not null default '{"read": true, "book": true, "cancel": false}',
  reminder_hours int not null default 24,
  waitlist_offers boolean not null default true
);

create table fernhill.clinicians (
  ws uuid not null references fernhill.workspaces on delete cascade,
  id text not null,
  name text not null,
  title text not null,
  focus text not null,
  days int[] not null,              -- ISO weekdays worked, 1 = Monday
  start_hour int not null,
  end_hour int not null,
  primary key (ws, id)
);

create table fernhill.services (
  ws uuid not null references fernhill.workspaces on delete cascade,
  id text not null,
  name text not null,
  minutes int not null,
  price_usd int not null,
  clinicians text[] not null,       -- who can deliver it
  primary key (ws, id)
);

create table fernhill.patients (
  ws uuid not null references fernhill.workspaces on delete cascade,
  id text not null,
  name text not null,
  dob date not null,
  phone text not null,
  email text,
  notes text not null default '',
  created_at timestamptz not null default now(),
  primary key (ws, id)
);

create table fernhill.appointments (
  ws uuid not null references fernhill.workspaces on delete cascade,
  id bigint generated always as identity primary key,
  patient_id text not null,
  clinician_id text not null,
  service_id text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'booked' check (status in ('booked', 'arrived', 'completed', 'no_show', 'cancelled')),
  channel text not null default 'front_desk' check (channel in ('front_desk', 'online', 'assistant')),
  price_usd int not null default 0,
  notes text not null default '',
  booked_by text not null default 'Front desk',
  cancel_reason text,
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  foreign key (ws, patient_id) references fernhill.patients (ws, id) on delete cascade,
  foreign key (ws, clinician_id) references fernhill.clinicians (ws, id) on delete cascade,
  foreign key (ws, service_id) references fernhill.services (ws, id) on delete cascade
);
create index on fernhill.appointments (ws, starts_at);

-- Patients waiting for an earlier or specific slot. A cancellation that fits triggers an offer.
create table fernhill.waitlist (
  ws uuid not null references fernhill.workspaces on delete cascade,
  id int not null, patient_id text not null, service_id text not null, clinician_id text,
  earliest date not null, latest date not null,
  preferred text not null default 'any' check (preferred in ('any', 'mornings', 'afternoons')),
  notes text not null default '',
  status text not null default 'waiting' check (status in ('waiting', 'offered', 'booked', 'removed')),
  offer text, created_at timestamptz not null default now(),
  primary key (ws, id)
);

-- Reminders, confirmations and waitlist offers. Logged here; the sandbox never sends real texts or email.
create table fernhill.messages (
  ws uuid not null references fernhill.workspaces on delete cascade,
  id bigint generated always as identity primary key,
  appointment_id bigint, patient_id text not null,
  channel text not null check (channel in ('sms', 'email')),
  kind text not null check (kind in ('reminder', 'confirmation', 'cancellation', 'waitlist_offer')),
  body text not null, send_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled', 'sent', 'cancelled')),
  created_at timestamptz not null default now()
);
create index on fernhill.messages (ws, send_at desc);

-- Every MCP tool call, shown live on the front desk page.
create table fernhill.mcp_log (
  ws uuid not null references fernhill.workspaces on delete cascade,
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  client text not null,
  tool text not null,
  args jsonb not null,
  ok boolean not null,
  summary text not null
);
create index on fernhill.mcp_log (ws, id desc);

do $$ declare t text; begin
  foreach t in array array['workspaces','clinicians','services','patients','appointments','waitlist','messages','mcp_log'] loop
    execute format('alter table fernhill.%I enable row level security', t);
  end loop;
end $$;

-- New workspace: copy clinicians, services and patients, then fill the next 10 days with a believable schedule.
create or replace function fernhill.ensure_workspace(p_ws uuid) returns void language plpgsql as $$
declare
  tpl uuid := '00000000-0000-0000-0000-000000000000';
  today date := (now() at time zone 'America/Los_Angeles')::date;
  d date;
  i int := 0;
  slot record;
begin
  if exists (select 1 from fernhill.workspaces where id = p_ws) then return; end if;
  delete from fernhill.workspaces where id <> tpl and created_at < now() - interval '3 days';
  insert into fernhill.workspaces (id) values (p_ws) on conflict do nothing;
  insert into fernhill.clinicians select p_ws, id, name, title, focus, days, start_hour, end_hour from fernhill.clinicians where ws = tpl;
  insert into fernhill.services select p_ws, id, name, minutes, price_usd, clinicians from fernhill.services where ws = tpl;
  insert into fernhill.patients (ws, id, name, dob, phone, email) select p_ws, id, name, dob, phone, email from fernhill.patients where ws = tpl;

  -- A fixed weekly pattern (clinician, service, local start time) from 3 weeks ago to 10 days ahead,
  -- skipped on days the clinician doesn't work. Past visits are completed, with a few no-shows and cancellations.
  for d in select generate_series(today - 21, today + 9, interval '1 day')::date loop
    for slot in
      select * from (values
        ('hruiz', 'initial', '08:00'), ('hruiz', 'followup', '09:30'), ('hruiz', 'needling', '10:30'), ('hruiz', 'followup', '13:00'), ('hruiz', 'followup', '15:30'),
        ('tlind', 'followup', '08:30'), ('tlind', 'initial', '10:00'), ('tlind', 'followup', '14:00'), ('tlind', 'telehealth', '16:30'),
        ('mtana', 'postop', '09:00'), ('mtana', 'postop', '11:00'), ('mtana', 'initial', '13:30'), ('mtana', 'followup', '15:00'),
        ('jpier', 'massage', '10:00'), ('jpier', 'massage', '11:00'), ('jpier', 'massage', '14:00'), ('jpier', 'massage', '16:00')
      ) as v(clin, svc, t)
    loop
      i := i + 1;
      -- Leave gaps so there is real availability: skip about a third of the pattern, varying by day.
      continue when (i + extract(doy from d)::int) % 3 = 0;
      continue when not exists (select 1 from fernhill.clinicians c where c.ws = p_ws and c.id = slot.clin and extract(isodow from d)::int = any (c.days));
      insert into fernhill.appointments (ws, patient_id, clinician_id, service_id, starts_at, ends_at, notes, status, channel, price_usd, booked_by)
      select p_ws, 'P-' || lpad(((i * 7) % 24 + 1)::text, 3, '0'), slot.clin, slot.svc,
             (d + slot.t::time) at time zone 'America/Los_Angeles',
             (d + slot.t::time) at time zone 'America/Los_Angeles' + make_interval(mins => s.minutes), '',
             case when (d + slot.t::time) at time zone 'America/Los_Angeles' > now() then 'booked'
                  when (d + slot.t::time) at time zone 'America/Los_Angeles' > now() - interval '45 minutes' then 'arrived'
                  when i % 19 = 0 then 'no_show' when i % 13 = 0 then 'cancelled' else 'completed' end,
             case when i % 4 = 0 then 'online' else 'front_desk' end, s.price_usd,
             case when i % 4 = 0 then 'Online booking' else 'Front desk' end
      from fernhill.services s where s.ws = p_ws and s.id = slot.svc;
    end loop;
  end loop;

  -- Reminders for the next two days: sent if the reminder time has passed, scheduled otherwise.
  insert into fernhill.messages (ws, appointment_id, patient_id, channel, kind, body, send_at, status)
  select p_ws, a.id, a.patient_id, case when p.email is null then 'sms' else 'email' end, 'reminder',
         'Hi ' || split_part(p.name, ' ', 1) || ', a reminder of your ' || lower(s.name) || ' with ' || split_part(c.name, ' ', 1) || ' at Fernhill on '
           || to_char(a.starts_at at time zone 'America/Los_Angeles', 'FMDay, FMMonth FMDD "at" FMHH12:MI am') || '. Reply C to confirm or call (503) 555-0150 to change it.',
         a.starts_at - interval '24 hours', case when a.starts_at - interval '24 hours' < now() then 'sent' else 'scheduled' end
  from fernhill.appointments a join fernhill.patients p on p.ws = a.ws and p.id = a.patient_id
  join fernhill.services s on s.ws = a.ws and s.id = a.service_id join fernhill.clinicians c on c.ws = a.ws and c.id = a.clinician_id
  where a.ws = p_ws and a.status = 'booked' and a.starts_at < now() + interval '48 hours';

  insert into fernhill.waitlist (ws, id, patient_id, service_id, clinician_id, earliest, latest, preferred, notes, created_at) values
    (p_ws, 1, 'P-009', 'followup', 'hruiz', today, today + 7, 'mornings', 'Ankle sprain, wants to see Hannah sooner', now() - interval '3 days'),
    (p_ws, 2, 'P-015', 'massage', null, today, today + 5, 'afternoons', 'Any massage therapist', now() - interval '2 days'),
    (p_ws, 3, 'P-020', 'initial', null, today + 1, today + 10, 'any', 'New patient, lower back pain', now() - interval '1 day'),
    (p_ws, 4, 'P-012', 'postop', 'mtana', today, today + 6, 'any', 'ACL repair, week 3', now() - interval '20 hours'),
    (p_ws, 5, 'P-018', 'followup', 'tlind', today + 2, today + 9, 'mornings', '', now() - interval '6 hours');
  update fernhill.patients set notes = 'Prefers text messages. Left knee, post ACL repair (Sept).' where ws = p_ws and id = 'P-012';
  update fernhill.patients set notes = 'Runner. Recurring right ankle sprains.' where ws = p_ws and id = 'P-009';
end $$;

insert into fernhill.workspaces (id) values ('00000000-0000-0000-0000-000000000000');

insert into fernhill.clinicians values
  ('00000000-0000-0000-0000-000000000000', 'hruiz', 'Hannah Ruiz', 'DPT', 'Sports injuries, knees and ankles', '{1,2,3,4,5}', 8, 17),
  ('00000000-0000-0000-0000-000000000000', 'tlind', 'Theo Lindqvist', 'PT', 'Back and neck pain, desk posture', '{1,2,3,4,6}', 8, 18),
  ('00000000-0000-0000-0000-000000000000', 'mtana', 'Mei Tanaka', 'DPT', 'Rehab after surgery, shoulders and hips', '{2,3,4,5}', 9, 17),
  ('00000000-0000-0000-0000-000000000000', 'jpier', 'Jonah Pierce', 'LMT', 'Sports and deep tissue massage', '{1,3,5,6}', 10, 18);

insert into fernhill.services values
  ('00000000-0000-0000-0000-000000000000', 'initial', 'Initial assessment', 60, 165, '{hruiz,tlind,mtana}'),
  ('00000000-0000-0000-0000-000000000000', 'followup', 'Follow-up treatment', 30, 95, '{hruiz,tlind,mtana}'),
  ('00000000-0000-0000-0000-000000000000', 'postop', 'Post-surgery rehab session', 45, 120, '{mtana}'),
  ('00000000-0000-0000-0000-000000000000', 'needling', 'Dry needling', 30, 90, '{hruiz,tlind}'),
  ('00000000-0000-0000-0000-000000000000', 'massage', 'Sports massage', 45, 85, '{jpier}'),
  ('00000000-0000-0000-0000-000000000000', 'telehealth', 'Telehealth check-in', 20, 60, '{hruiz,tlind,mtana}');

insert into fernhill.patients (ws, id, name, dob, phone, email) values
  ('00000000-0000-0000-0000-000000000000', 'P-001', 'Olivia Bennett', '1988-03-14', '(503) 555-0101', 'olivia.b@mailbox.example'),
  ('00000000-0000-0000-0000-000000000000', 'P-002', 'Marcus Delgado', '1979-11-02', '(503) 555-0102', 'mdelgado@mailbox.example'),
  ('00000000-0000-0000-0000-000000000000', 'P-003', 'Priya Nair', '1992-06-21', '(503) 555-0103', 'priya.nair@mailbox.example'),
  ('00000000-0000-0000-0000-000000000000', 'P-004', 'Sam Kowalski', '1965-01-30', '(503) 555-0104', null),
  ('00000000-0000-0000-0000-000000000000', 'P-005', 'Grace Whitfield', '2001-09-09', '(503) 555-0105', 'gracew@mailbox.example'),
  ('00000000-0000-0000-0000-000000000000', 'P-006', 'Daniel Osei', '1984-12-17', '(503) 555-0106', 'd.osei@mailbox.example'),
  ('00000000-0000-0000-0000-000000000000', 'P-007', 'Hana Sato', '1996-04-05', '(503) 555-0107', 'hana.sato@mailbox.example'),
  ('00000000-0000-0000-0000-000000000000', 'P-008', 'Luke Brennan', '1973-07-28', '(503) 555-0108', 'lbrennan@mailbox.example'),
  ('00000000-0000-0000-0000-000000000000', 'P-009', 'Isabel Moreno', '1990-02-11', '(503) 555-0109', 'isabel.m@mailbox.example'),
  ('00000000-0000-0000-0000-000000000000', 'P-010', 'Ethan Park', '2004-10-19', '(503) 555-0110', 'ethan.park@mailbox.example'),
  ('00000000-0000-0000-0000-000000000000', 'P-011', 'Ruth Abernathy', '1952-05-23', '(503) 555-0111', null),
  ('00000000-0000-0000-0000-000000000000', 'P-012', 'Kofi Mensah', '1987-08-08', '(503) 555-0112', 'kofi.m@mailbox.example'),
  ('00000000-0000-0000-0000-000000000000', 'P-013', 'Chloe Fischer', '1999-12-01', '(503) 555-0113', 'chloe.f@mailbox.example'),
  ('00000000-0000-0000-0000-000000000000', 'P-014', 'Victor Huang', '1981-03-03', '(503) 555-0114', 'vhuang@mailbox.example'),
  ('00000000-0000-0000-0000-000000000000', 'P-015', 'Nora Callahan', '1976-06-16', '(503) 555-0115', 'nora.c@mailbox.example'),
  ('00000000-0000-0000-0000-000000000000', 'P-016', 'Ahmed Rahimi', '1993-09-27', '(503) 555-0116', 'a.rahimi@mailbox.example'),
  ('00000000-0000-0000-0000-000000000000', 'P-017', 'Lily Thompson', '2007-01-12', '(503) 555-0117', null),
  ('00000000-0000-0000-0000-000000000000', 'P-018', 'Oscar Lindgren', '1968-11-29', '(503) 555-0118', 'oscar.l@mailbox.example'),
  ('00000000-0000-0000-0000-000000000000', 'P-019', 'Maya Goldberg', '1985-05-06', '(503) 555-0119', 'maya.g@mailbox.example'),
  ('00000000-0000-0000-0000-000000000000', 'P-020', 'Tomas Novak', '1990-08-14', '(503) 555-0120', 'tnovak@mailbox.example'),
  ('00000000-0000-0000-0000-000000000000', 'P-021', 'Ava Richardson', '1998-03-25', '(503) 555-0121', 'ava.r@mailbox.example'),
  ('00000000-0000-0000-0000-000000000000', 'P-022', 'Ben Adeyemi', '1982-07-07', '(503) 555-0122', 'ben.adeyemi@mailbox.example'),
  ('00000000-0000-0000-0000-000000000000', 'P-023', 'Sofia Rossi', '1994-10-30', '(503) 555-0123', 'sofia.rossi@mailbox.example'),
  ('00000000-0000-0000-0000-000000000000', 'P-024', 'Jack Mitchell', '1971-02-18', '(503) 555-0124', null);
