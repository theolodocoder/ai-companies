-- Larkspur Row Residential: resident portal, owner portal and manager console with an AI help desk,
-- AI maintenance triage and a manager-editable knowledge base.
-- The template workspace (all zeros) holds only the documents and their embedded chunks.
-- Every visitor gets a private workspace: documents are copied, the rest is generated relative to today.
create schema if not exists larkspur;

create table larkspur.workspaces (
  id uuid primary key,
  created_at timestamptz not null default now(),
  assistant_name text not null default 'Ask Larkspur',
  widget_greeting text not null default 'Hi, I can answer questions about leases, rent, repairs and building rules.'
);

create table larkspur.properties (
  ws uuid not null references larkspur.workspaces on delete cascade,
  id text not null, name text not null, address text not null, city text not null,
  owner_id text, year_built int,
  primary key (ws, id)
);

create table larkspur.units (
  ws uuid not null references larkspur.workspaces on delete cascade,
  id text not null, property_id text not null, label text not null,
  beds int not null, baths numeric not null, sqft int not null, rent numeric(10,2) not null,
  primary key (ws, id)
);

create table larkspur.people (
  ws uuid not null references larkspur.workspaces on delete cascade,
  id text not null,
  role text not null check (role in ('resident', 'owner', 'staff')),
  name text not null, email text not null, phone text not null,
  unit_id text, pet text,
  primary key (ws, id)
);

create table larkspur.leases (
  ws uuid not null references larkspur.workspaces on delete cascade,
  id text not null, unit_id text not null, resident_id text not null,
  starts date not null, ends date not null, rent numeric(10,2) not null, deposit numeric(10,2) not null,
  autopay boolean not null default false,
  primary key (ws, id)
);

create table larkspur.ledger (
  ws uuid not null references larkspur.workspaces on delete cascade,
  id bigint generated always as identity primary key,
  resident_id text not null,
  on_date date not null,
  kind text not null check (kind in ('charge', 'payment', 'credit')),
  description text not null,
  amount numeric(10,2) not null,       -- charges positive, payments and credits negative
  method text
);
create index on larkspur.ledger (ws, resident_id, on_date);

create table larkspur.maintenance (
  ws uuid not null references larkspur.workspaces on delete cascade,
  id bigint generated always as identity primary key,
  number int not null,
  unit_id text not null, resident_id text not null,
  title text not null, description text not null,
  category text not null default 'other' check (category in ('plumbing', 'electrical', 'heating_cooling', 'appliance', 'pest', 'locks_access', 'structural', 'other')),
  urgency text not null default 'routine' check (urgency in ('emergency', 'urgent', 'routine')),
  status text not null default 'new' check (status in ('new', 'scheduled', 'in_progress', 'waiting_parts', 'done', 'cancelled')),
  entry_ok boolean not null default true,
  visit_window text, assigned_to text,
  respond_by timestamptz,
  triage jsonb,                         -- AI triage output, null when set by staff
  triage_source text not null default 'staff' check (triage_source in ('staff', 'ai')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on larkspur.maintenance (ws, created_at desc);

create table larkspur.maintenance_notes (
  ws uuid not null references larkspur.workspaces on delete cascade,
  id bigint generated always as identity primary key,
  request_id bigint not null references larkspur.maintenance on delete cascade,
  at timestamptz not null default now(),
  actor text not null, body text not null, internal boolean not null default false
);

create table larkspur.documents (
  ws uuid not null references larkspur.workspaces on delete cascade,
  id text not null, title text not null,
  audience text not null check (audience in ('tenant', 'owner', 'all')),
  source text not null default 'policy' check (source in ('policy', 'upload', 'answer')),
  filename text,
  status text not null default 'ready' check (status in ('indexing', 'ready', 'failed')),
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (ws, id)
);

create table larkspur.chunks (
  ws uuid not null references larkspur.workspaces on delete cascade,
  id text not null,                     -- '<doc>-<clause>'
  doc_id text not null, clause text not null, heading text not null, body text not null, ord int not null,
  embedding vector(768),
  tsv tsvector generated always as (to_tsvector('english', heading || ' ' || body)) stored,
  primary key (ws, id),
  foreign key (ws, doc_id) references larkspur.documents (ws, id) on delete cascade
);
create index on larkspur.chunks using gin (tsv);

create table larkspur.questions (
  ws uuid not null references larkspur.workspaces on delete cascade,
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  person_id text, audience text not null, channel text not null default 'portal' check (channel in ('portal', 'widget')),
  question text not null,
  status text not null check (status in ('answered', 'abstained')),
  answer text not null default '', citations jsonb not null default '[]', route text, reason text,
  feedback text check (feedback in ('helpful', 'wrong')),
  resolved_by_doc text                  -- set when a manager wrote an answer for a refused question
);
create index on larkspur.questions (ws, at desc);

create table larkspur.owner_statements (
  ws uuid not null references larkspur.workspaces on delete cascade,
  property_id text not null, month date not null,
  rent_collected numeric(10,2) not null, management_fee numeric(10,2) not null,
  repairs numeric(10,2) not null, payout numeric(10,2) not null,
  primary key (ws, property_id, month)
);

do $$ declare t text; begin
  foreach t in array array['workspaces','properties','units','people','leases','ledger','maintenance','maintenance_notes','documents','chunks','questions','owner_statements'] loop
    execute format('alter table larkspur.%I enable row level security', t);
  end loop;
end $$;

-- Hybrid retrieval inside one workspace: cosine similarity and full-text rank fused with reciprocal rank fusion.
create or replace function larkspur.search(p_ws uuid, q_embedding vector(768), q_text text, q_audience text, k int default 6)
returns table (id text, doc_id text, doc_title text, clause text, heading text, body text, similarity float, score float)
language sql stable as $$
  with allowed as (
    select c.*, d.title as doc_title from larkspur.chunks c
    join larkspur.documents d on d.ws = c.ws and d.id = c.doc_id
    where c.ws = p_ws and d.status = 'ready' and d.audience in ('all', q_audience) and c.embedding is not null
  ),
  semantic as (
    select a.id, row_number() over (order by a.embedding <=> q_embedding) as r
    from allowed a order by a.embedding <=> q_embedding limit 20
  ),
  -- OR the query terms: natural questions rarely contain every word of a clause. Weighted at 30% in the fusion
  -- because common words ("fee", "cost") match many clauses; measured on the eval set, full weight lowered recall.
  keyword as (
    select a.id, row_number() over (order by ts_rank_cd(a.tsv, to_tsquery('english', replace(plainto_tsquery('english', q_text)::text, '&', '|'))) desc) as r
    from allowed a where a.tsv @@ to_tsquery('english', replace(plainto_tsquery('english', q_text)::text, '&', '|')) limit 20
  ),
  fused as (
    select coalesce(s.id, kw.id) as id, coalesce(1.0 / (60 + s.r), 0) + coalesce(0.3 / (60 + kw.r), 0) as score
    from semantic s full outer join keyword kw on kw.id = s.id
  )
  select a.id, a.doc_id, a.doc_title, a.clause, a.heading, a.body, 1 - (a.embedding <=> q_embedding) as similarity, f.score
  from fused f join allowed a on a.id = f.id
  order by f.score desc limit k
$$;

insert into larkspur.workspaces (id) values ('00000000-0000-0000-0000-000000000000');

create or replace function larkspur.ensure_workspace(p_ws uuid) returns void language plpgsql as $$
declare
  tpl uuid := '00000000-0000-0000-0000-000000000000';
  today date := (now() at time zone 'America/Los_Angeles')::date;
  m0 date := date_trunc('month', today)::date;
  names text[] := array['Maya Ortiz','James Holloway','Aisha Bello','Ryan Kowalczyk','Sofia Lindgren','Marcus Greene','Elena Petrova','Tyler Brooks','Nadia Rahman','Chris Delaney',
    'Hannah Weiss','Omar Haddad','Jasmine Carter','Liam O''Connor','Priya Shah','Diego Alvarez','Mei Chen','Noah Fischer','Zara Ahmed','Ben Whitaker',
    'Carmen Ruiz','Kwame Asante','Lucy Harper','Ivan Morozov','Grace Kim','Samuel Adeyemi','Olivia Grant','Mateo Silva','Hiro Tanaka','Ruth Okafor',
    'Ethan Moore','Leila Nasser','Victor Hughes','Anna Kowalski','Felix Wagner','Tara Singh','Jonah Price','Isla Murray','Kenji Mori','Clara Dubois',
    'Arjun Mehta','Bianca Rossi','Tomas Novak','Yara Haddad','Malik Johnson','Eva Lindqvist','Rafael Costa','Nora Byrne','Sanjay Patel','Ingrid Holm',
    'Theo Marsh','Amara Obi','Lucas Meyer','Rosa Jimenez','Owen Clarke','Fatima Zahra'];
  pets text[] := array['Miso (cat)', null, null, 'Biscuit (dog)', null, null, 'Pepper (cat)', null, null, null, 'Juniper (dog)', null];
  u record; i int := 0; r text; lease_start date; m date; k int; unpaid boolean;
  first_k int := case when extract(day from today) > 5 then -1 else 0 end;  -- after the grace period, next month's charges are posted and due
begin
  if exists (select 1 from larkspur.workspaces where id = p_ws) then return; end if;
  delete from larkspur.workspaces where id <> tpl and created_at < now() - interval '3 days';
  insert into larkspur.workspaces (id, assistant_name, widget_greeting)
    select p_ws, assistant_name, widget_greeting from larkspur.workspaces where id = tpl;
  insert into larkspur.documents (ws, id, title, audience, source, filename, status, error, created_at, updated_at)
    select p_ws, id, title, audience, source, filename, status, error, now() - interval '40 days', now() - interval '40 days' from larkspur.documents where ws = tpl;
  insert into larkspur.chunks (ws, id, doc_id, clause, heading, body, ord, embedding)
    select p_ws, id, doc_id, clause, heading, body, ord, embedding from larkspur.chunks where ws = tpl;

  insert into larkspur.properties values
    (p_ws, 'LR', '410 Larkspur Row', '410 Larkspur Row', 'Portland, OR 97209', null, 2019),
    (p_ws, 'AC', 'Alder Court', '1120 Alder Court', 'Portland, OR 97205', 'O-1', 1962),
    (p_ws, 'FS', '88 Fenwick Street', '88 Fenwick Street', 'Portland, OR 97217', 'O-1', 1926);
  insert into larkspur.people values
    (p_ws, 'O-1', 'owner', 'Daniel Reyes', 'daniel.reyes@mailbox.example', '(503) 555-0161', null, null),
    (p_ws, 'S-1', 'staff', 'Alex Morgan', 'alex@larkspurrow.example', '(555) 014-2200', null, null);

  -- 410 Larkspur Row: floors 1 to 6, units A to H.
  for f in 1..6 loop
    for j in 1..8 loop
      insert into larkspur.units values (p_ws, f || chr(64 + j), 'LR', f || chr(64 + j),
        case when j in (1, 8) then 2 when j = 4 then 0 else 1 end, case when j in (1, 8) then 2 else 1 end,
        case when j in (1, 8) then 940 when j = 4 then 520 else 690 end,
        case when j in (1, 8) then 2350 when j = 4 then 1450 else 1795 end + f * 25);
    end loop;
  end loop;
  update larkspur.units set beds = 2, baths = 1, sqft = 870, rent = 2050 where ws = p_ws and id = '4C';
  insert into larkspur.units select p_ws, 'AC-' || n, 'AC', 'Unit ' || n, 2, 1, 820, 1695 from generate_series(1, 6) n;
  insert into larkspur.units select p_ws, 'FS-' || n, 'FS', 'Unit ' || n, case when n < 3 then 1 else 2 end, 1, case when n < 3 then 610 else 780 end, case when n < 3 then 1325 else 1575 end from generate_series(1, 4) n;

  -- Residents: about 9 in 10 units are let. Maya Ortiz lives in 4C.
  for u in select * from larkspur.units where ws = p_ws order by property_id desc, id loop
    continue when (hashtext(u.id) % 11) = 0 and u.id <> '4C';
    i := i + 1;
    exit when i > array_length(names, 1);
    r := 'R-' || lpad(i::text, 3, '0');
    insert into larkspur.people values (p_ws, r, 'resident', case when u.id = '4C' then 'Maya Ortiz' else names[(i % array_length(names, 1)) + 1] end,
      lower(replace(replace(case when u.id = '4C' then 'Maya Ortiz' else names[(i % array_length(names, 1)) + 1] end, ' ', '.'), '''', '')) || '@mailbox.example',
      '(503) 555-' || lpad((200 + i)::text, 4, '0'), u.id, case when u.id = '4C' then 'Miso (cat)' else pets[(i % 12) + 1] end);
    lease_start := (m0 - make_interval(months => 1 + (i * 5) % 11))::date;  -- every lease is current
    insert into larkspur.leases values (p_ws, 'L-' || lpad(i::text, 3, '0'), u.id, r, lease_start, (lease_start + interval '12 months' - interval '1 day')::date, u.rent, u.rent, i % 3 = 0);
  end loop;
  update larkspur.people set id = 'R-MAYA' where ws = p_ws and unit_id = '4C';
  update larkspur.leases set resident_id = 'R-MAYA', starts = (m0 - interval '3 months')::date, ends = (m0 + interval '9 months' - interval '1 day')::date, autopay = false where ws = p_ws and unit_id = '4C';

  -- Ledger: the last 5 months of charges and payments, plus next month's charges once this month's grace period is over.
  for u in select l.resident_id, l.rent, l.starts, l.autopay, p.pet, p.unit_id from larkspur.leases l join larkspur.people p on p.ws = l.ws and p.id = l.resident_id where l.ws = p_ws loop
    for k in first_k..4 loop
      m := (m0 - make_interval(months => k))::date;
      continue when m < date_trunc('month', u.starts);
      insert into larkspur.ledger (ws, resident_id, on_date, kind, description, amount) values
        (p_ws, u.resident_id, m, 'charge', 'Rent, ' || to_char(m, 'FMMonth YYYY'), u.rent),
        (p_ws, u.resident_id, m, 'charge', 'Water, sewer and trash', 65);
      if u.pet is not null then insert into larkspur.ledger (ws, resident_id, on_date, kind, description, amount) values (p_ws, u.resident_id, m, 'charge', 'Pet rent', 35); end if;
      if u.unit_id = '4C' then insert into larkspur.ledger (ws, resident_id, on_date, kind, description, amount) values (p_ws, u.resident_id, m, 'charge', 'Parking, second space', 35); end if;
      -- Paid in full for past months, except a few residents who are behind.
      unpaid := k = -1
             or (k = 0 and first_k = 0 and (u.autopay = false or extract(day from today) < 2))
             or (k = 1 and hashtext(u.resident_id) % 9 = 0);
      if not unpaid then
        insert into larkspur.ledger (ws, resident_id, on_date, kind, description, amount, method)
          select p_ws, u.resident_id, m + (hashtext(u.resident_id || k) % 4 + 4) % 4 + 1, 'payment', 'Payment, thank you', -sum(amount),
                 case when u.autopay then 'Autopay, bank' else 'Bank transfer' end
          from larkspur.ledger where ws = p_ws and resident_id = u.resident_id and on_date = m and kind = 'charge';
      end if;
      if k = 1 and hashtext(u.resident_id) % 9 = 0 then
        insert into larkspur.ledger (ws, resident_id, on_date, kind, description, amount) values (p_ws, u.resident_id, m + 5, 'charge', 'Late fee', 75);
      end if;
    end loop;
  end loop;
  -- Maya's one-time pet fee when Miso moved in.
  insert into larkspur.ledger (ws, resident_id, on_date, kind, description, amount) values (p_ws, 'R-MAYA', (m0 - interval '3 months' + interval '17 days')::date, 'charge', 'Pet fee, Miso', 300);
  insert into larkspur.ledger (ws, resident_id, on_date, kind, description, amount, method) values (p_ws, 'R-MAYA', (m0 - interval '3 months' + interval '17 days')::date, 'payment', 'Payment, thank you', -300, 'Card, Visa 4417');

  -- Maintenance history, set by staff (no AI triage on seeded requests).
  insert into larkspur.maintenance (ws, number, unit_id, resident_id, title, description, category, urgency, status, entry_ok, visit_window, assigned_to, created_at, updated_at)
  select p_ws, 4800 + n, p.unit_id, p.id, v.title, v.descr, v.cat, v.urg, v.st, true, v.win, v.who,
         now() - make_interval(days => v.ago, hours => n), now() - make_interval(days => greatest(v.ago - 1, 0))
  from (values
    (1, 'Kitchen sink leaking under cabinet', 'Water is dripping from the pipe under the kitchen sink. I put a bowl under it.', 'plumbing', 'urgent', 'scheduled', 'Tomorrow, 10 am to 12 pm', 'Rosa (plumbing)', 2, '4C'),
    (2, 'Bathroom fan making noise', 'The bathroom fan rattles loudly when it runs.', 'electrical', 'routine', 'waiting_parts', null, 'Dev (maintenance)', 8, '4C'),
    (3, 'Replace mailbox key', 'Lost my mailbox key, need a replacement.', 'locks_access', 'routine', 'done', null, 'Front desk', 20, '4C'),
    (4, 'No heat in bedroom', 'The bedroom radiator is cold, the rest of the unit is fine.', 'heating_cooling', 'urgent', 'in_progress', 'Today, 1 pm to 3 pm', 'Dev (maintenance)', 1, '2B'),
    (5, 'Dishwasher not draining', 'Standing water at the bottom after every cycle.', 'appliance', 'routine', 'new', null, null, 0, '5F'),
    (6, 'Ants in kitchen', 'Small ants along the window sill in the kitchen.', 'pest', 'routine', 'scheduled', 'Next pest visit, Thursday', 'Pest control vendor', 3, '1D'),
    (7, 'Front door lock sticking', 'Key is hard to turn in the front door lock.', 'locks_access', 'routine', 'done', null, 'Dev (maintenance)', 12, '3A'),
    (8, 'Toilet running constantly', 'Toilet keeps running after flushing.', 'plumbing', 'routine', 'done', null, 'Rosa (plumbing)', 15, '6G'),
    (9, 'Water stain on ceiling', 'Brown stain spreading on the living room ceiling.', 'plumbing', 'urgent', 'in_progress', 'Today, 9 am to 11 am', 'Rosa (plumbing)', 1, '3E'),
    (10, 'Garbage disposal jammed', 'Disposal hums but does not spin.', 'appliance', 'routine', 'new', null, null, 0, '4H'),
    (11, 'Bedroom window will not close', 'The bedroom window is stuck open a few inches.', 'structural', 'urgent', 'new', null, null, 0, 'AC-3'),
    (12, 'Light fixture flickering', 'Hallway light flickers on and off.', 'electrical', 'routine', 'done', null, 'Dev (maintenance)', 25, 'FS-2'),
    (13, 'Fridge not cold', 'Fridge is warm, freezer still works.', 'appliance', 'urgent', 'done', null, 'Appliance vendor', 18, '2G'),
    (14, 'Smoke detector chirping', 'Beeping every minute in the hallway.', 'electrical', 'routine', 'done', null, 'Front desk', 9, '5B'),
    (15, 'Shower drain slow', 'Water pools in the shower.', 'plumbing', 'routine', 'scheduled', 'Friday, 2 pm to 4 pm', 'Rosa (plumbing)', 4, 'AC-1'),
    (16, 'Radiator banging at night', 'Loud banging from the radiator around 2 am.', 'heating_cooling', 'routine', 'new', null, null, 1, 'FS-4')
  ) as v(n, title, descr, cat, urg, st, win, who, ago, unit)
  join larkspur.people p on p.ws = p_ws and p.unit_id = v.unit and p.role = 'resident';

  -- Response deadlines from the Maintenance Policy, section 4.
  update larkspur.maintenance set respond_by = created_at + case urgency when 'emergency' then interval '4 hours' when 'urgent' then interval '24 hours' else interval '7 days' end where ws = p_ws;

  insert into larkspur.maintenance_notes (ws, request_id, at, actor, body, internal)
  select p_ws, m.id, m.updated_at, 'Alex Morgan',
         case m.status when 'scheduled' then 'Scheduled for ' || m.visit_window || '. The technician will knock first.'
                       when 'waiting_parts' then 'Replacement fan motor ordered. We will schedule the visit when it arrives.'
                       when 'done' then 'Fixed. Let us know if anything else comes up.'
                       when 'in_progress' then 'Technician is on the way.' else null end, false
  from larkspur.maintenance m where m.ws = p_ws and m.status <> 'new';

  -- Owner statements for Daniel's two buildings, last 6 months. Fee 8% of rent collected (owner agreement, clause 1).
  insert into larkspur.owner_statements
  select p_ws, pr.id, (m0 - make_interval(months => s))::date, rc, round(rc * 0.08, 2), rp, rc - round(rc * 0.08, 2) - rp
  from larkspur.properties pr
  cross join generate_series(1, 6) s
  cross join lateral (select coalesce(sum(rent), 0) * (case when s = 3 then 0.83 else 1 end) as rc from larkspur.units where ws = p_ws and property_id = pr.id) a
  cross join lateral (select (array[0, 185, 412.5, 0, 960, 140])[s] * (case when pr.id = 'FS' then 1.4 else 1 end) as rp) b
  where pr.ws = p_ws and pr.owner_id = 'O-1';
end $$;
