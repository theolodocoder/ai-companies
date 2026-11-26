-- Kestrel Freight Lines: ops inbox with an AI agent, loads, claims, quotes and a customer portal.
-- Every visitor gets a private workspace generated relative to the current time.
create schema if not exists kestrel;

create table kestrel.workspaces (
  id uuid primary key,
  created_at timestamptz not null default now(),
  reply_target_minutes int not null default 60,
  auto_draft boolean not null default true,
  -- Per action: 'ask' needs a person, 'auto' runs without approval.
  autonomy jsonb not null default '{"send_reply": "ask", "update_shipment": "ask", "open_claim": "ask", "send_quote": "ask"}'
);

create table kestrel.customers (
  ws uuid not null references kestrel.workspaces on delete cascade,
  id text not null, company text not null, contact text not null, email text not null, phone text not null,
  city text not null, terms text not null default 'Net 30', since date not null,
  primary key (ws, id)
);

create table kestrel.shipments (
  ws uuid not null references kestrel.workspaces on delete cascade,
  pro text not null, po text, customer_id text not null,
  mode text not null check (mode in ('FTL', 'LTL', 'Reefer')),
  origin text not null, destination text not null,
  pieces int not null, weight_lb int not null, commodity text not null,
  status text not null check (status in ('booked', 'picked_up', 'in_transit', 'delayed', 'out_for_delivery', 'delivered', 'exception')),
  pickup_at timestamptz not null, eta timestamptz not null, delivered_at timestamptz,
  delivery_window text, delivery_contact text, driver text, truck text,
  rate numeric(10,2) not null,
  pod_signed_by text,
  notes text not null default '',
  updated_at timestamptz not null default now(),
  primary key (ws, pro),
  foreign key (ws, customer_id) references kestrel.customers (ws, id) on delete cascade
);

create table kestrel.events (
  ws uuid not null references kestrel.workspaces on delete cascade,
  id bigint generated always as identity primary key,
  pro text not null, at timestamptz not null, location text not null,
  kind text not null default 'transit' check (kind in ('pickup', 'transit', 'delay', 'exception', 'delivered', 'note')),
  detail text not null,
  foreign key (ws, pro) references kestrel.shipments (ws, pro) on delete cascade
);
create index on kestrel.events (ws, pro, at);

create table kestrel.conversations (
  ws uuid not null references kestrel.workspaces on delete cascade,
  id bigint generated always as identity primary key,
  subject text not null, from_name text not null, from_email text not null,
  customer_id text, pro text,
  channel text not null default 'email' check (channel in ('email', 'portal')),
  status text not null default 'open' check (status in ('open', 'needs_approval', 'done')),
  assigned_to text,
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  last_at timestamptz not null default now()
);
create index on kestrel.conversations (ws, last_at desc);

create table kestrel.messages (
  ws uuid not null references kestrel.workspaces on delete cascade,
  id bigint generated always as identity primary key,
  conversation_id bigint not null references kestrel.conversations on delete cascade,
  direction text not null check (direction in ('in', 'out', 'note')),
  author text not null, body text not null,
  at timestamptz not null default now()
);

create table kestrel.runs (
  ws uuid not null references kestrel.workspaces on delete cascade,
  id bigint generated always as identity primary key,
  conversation_id bigint not null references kestrel.conversations on delete cascade,
  started_at timestamptz not null default now(), finished_at timestamptz,
  trigger text not null default 'manual' check (trigger in ('manual', 'auto')),
  status text not null default 'running' check (status in ('running', 'done', 'failed', 'busy')),
  steps jsonb not null default '[]', model text, ms int
);

create table kestrel.actions (
  ws uuid not null references kestrel.workspaces on delete cascade,
  id bigint generated always as identity primary key,
  run_id bigint not null references kestrel.runs on delete cascade,
  conversation_id bigint not null references kestrel.conversations on delete cascade,
  kind text not null check (kind in ('send_reply', 'update_shipment', 'open_claim', 'send_quote')),
  payload jsonb not null, reason text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'auto')),
  decided_at timestamptz, decided_by text, edited boolean not null default false
);

create table kestrel.claims (
  ws uuid not null references kestrel.workspaces on delete cascade,
  number int not null, pro text not null, customer_id text not null,
  kind text not null check (kind in ('damage', 'shortage', 'loss', 'temperature')),
  description text not null, amount numeric(10,2),
  status text not null default 'open' check (status in ('open', 'investigating', 'approved', 'denied', 'paid')),
  opened_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  primary key (ws, number)
);

create table kestrel.quotes (
  ws uuid not null references kestrel.workspaces on delete cascade,
  number int not null, customer_id text, company text not null, contact_email text not null,
  origin text not null, destination text not null, mode text not null, pallets int not null, weight_lb int not null,
  pickup_date date, accessorials text[] not null default '{}',
  miles int not null, linehaul numeric(10,2) not null, fuel numeric(10,2) not null, extras numeric(10,2) not null, total numeric(10,2) not null,
  status text not null default 'draft' check (status in ('draft', 'sent', 'won', 'lost')),
  created_at timestamptz not null default now(),
  primary key (ws, number)
);

create table kestrel.policies (
  ws uuid not null references kestrel.workspaces on delete cascade,
  topic text not null, title text not null, body text not null, updated_at timestamptz not null default now(),
  primary key (ws, topic)
);

create table kestrel.audit_log (
  ws uuid not null references kestrel.workspaces on delete cascade,
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor text not null, kind text not null, summary text not null,
  data jsonb not null default '{}', run_id bigint, conversation_id bigint
);
create index on kestrel.audit_log (ws, at desc);

do $$ declare t text; begin
  foreach t in array array['workspaces','customers','shipments','events','conversations','messages','runs','actions','claims','quotes','policies','audit_log'] loop
    execute format('alter table kestrel.%I enable row level security', t);
  end loop;
end $$;

create or replace function kestrel.ensure_workspace(p_ws uuid) returns void language plpgsql as $$
declare
  t0 timestamptz := date_trunc('hour', now());
  cust record; i int := 0; n int; v_pro text; st text; pick timestamptz; eta timestamptz; dest text;
  dests text[] := array['Atlanta, GA','Chicago, IL','Nashville, TN','Indianapolis, IN','Kansas City, MO','St. Louis, MO','Charlotte, NC','Cincinnati, OH','Denver, CO','Dallas, TX','Louisville, KY','Columbus, OH'];
  drivers text[] := array['M. Alvarez','T. Booker','R. Singh','K. Okafor','D. Whitlock','S. Petrov','J. Nakamura','L. Fontaine'];
begin
  if exists (select 1 from kestrel.workspaces where id = p_ws) then return; end if;
  delete from kestrel.workspaces where created_at < now() - interval '3 days';
  insert into kestrel.workspaces (id) values (p_ws);

  insert into kestrel.customers values
    (p_ws, 'C-1042', 'Brightwell Home Goods', 'Dana Whitfield', 'dana.whitfield@brightwellhome.example', '(901) 555-0140', 'Memphis, TN', 'Net 30', '2023-03-01'),
    (p_ws, 'C-1077', 'Harlow Cabinet Co.', 'Marcus Bell', 'mbell@harlowcabinet.example', '(616) 555-0118', 'Grand Rapids, MI', 'Net 30', '2022-09-15'),
    (p_ws, 'C-1103', 'Summit Outdoor Supply', 'Priya Raman', 'priya@summitoutdoor.example', '(801) 555-0175', 'Salt Lake City, UT', 'Net 45', '2024-01-10'),
    (p_ws, 'C-1120', 'Pinecrest Foods', 'Luis Ortega', 'l.ortega@pinecrestfoods.example', '(559) 555-0133', 'Fresno, CA', 'Net 15', '2021-06-01'),
    (p_ws, 'C-1138', 'Oakridge Paper Co.', 'Janelle Price', 'jprice@oakridgepaper.example', '(404) 555-0190', 'Atlanta, GA', 'Net 30', '2024-05-20'),
    (p_ws, 'C-1151', 'Meridian Auto Parts', 'Victor Lang', 'vlang@meridianauto.example', '(317) 555-0102', 'Indianapolis, IN', 'Net 30', '2023-11-02'),
    (p_ws, 'C-1166', 'Riverbend Brewing', 'Sasha Klein', 'sasha@riverbendbrew.example', '(303) 555-0157', 'Denver, CO', 'Net 15', '2025-02-14');

  -- The story loads the inbox talks about.
  insert into kestrel.shipments (ws, pro, po, customer_id, mode, origin, destination, pieces, weight_lb, commodity, status, pickup_at, eta, delivered_at, delivery_window, delivery_contact, driver, truck, rate, pod_signed_by, notes, updated_at) values
    (p_ws, 'KF-48213', 'PO 77120', 'C-1042', 'FTL', 'Memphis, TN', 'Columbus, OH', 22, 38400, 'Home goods, boxed', 'delayed', t0 - interval '26 hours', t0 + interval '29 hours', null, to_char((t0 + interval '1 day') at time zone 'America/New_York', 'Dy FMMon FMDD') || ', 1 pm to 4 pm', 'Receiving desk (614) 555-0182', 'M. Alvarez', 'T-214', 2180, null, '', t0 - interval '4 hours'),
    (p_ws, 'KF-48219', 'PO 77131', 'C-1042', 'LTL', 'Memphis, TN', 'Pittsburgh, PA', 6, 4100, 'Home goods, boxed', 'in_transit', t0 - interval '23 hours', t0 + interval '50 hours', null, null, null, 'Linehaul', 'LH-09', 640, null, '', t0 - interval '8 hours'),
    (p_ws, 'KF-48226', 'PO 4471-B', 'C-1077', 'LTL', 'Grand Rapids, MI', 'Raleigh, NC', 14, 9800, 'Cabinets, crated', 'in_transit', t0 - interval '25 hours', t0 + interval '24 hours', null, to_char((t0 + interval '1 day') at time zone 'America/New_York', 'Dy FMMon FMDD') || ', 8 am to 12 pm', 'Dock 3, Tom (919) 555-0144', 'T. Booker', 'T-118', 1320, null, '', t0 - interval '6 hours'),
    (p_ws, 'KF-48207', 'SO-22918', 'C-1103', 'LTL', 'Salt Lake City, UT', 'Boise, ID', 9, 2650, 'Camping gear', 'delivered', t0 - interval '72 hours', t0 - interval '21 hours', t0 - interval '21 hours', to_char((t0 + interval '-1 day') at time zone 'America/New_York', 'Dy FMMon FMDD') || ', 9 am to 5 pm', null, 'R. Singh', 'T-301', 590, 'R. Castillo', '', t0 - interval '21 hours'),
    (p_ws, 'KF-48211', 'SO-22931', 'C-1103', 'FTL', 'Salt Lake City, UT', 'Reno, NV', 18, 31200, 'Camping gear', 'out_for_delivery', t0 - interval '27 hours', t0 + interval '4 hours', null, to_char((t0 + interval '0 hours') at time zone 'America/New_York', 'Dy FMMon FMDD') || ', 12 pm to 3 pm', null, 'R. Singh', 'T-301', 1540, null, '', t0 - interval '2 hours'),
    (p_ws, 'KF-48231', 'PF-90218', 'C-1120', 'Reefer', 'Fresno, CA', 'Phoenix, AZ', 20, 36000, 'Fresh produce, 34°F', 'exception', t0 - interval '17 hours', t0 + interval '8 hours', null, to_char((t0 + interval '0 hours') at time zone 'America/New_York', 'Dy FMMon FMDD') || ', 6 pm to 11 pm', 'Cold dock, Ana (602) 555-0119', 'K. Okafor', 'R-07', 2460, null, 'Set point 34°F', t0 - interval '1 hour'),
    (p_ws, 'KF-48202', 'PF-90177', 'C-1120', 'Reefer', 'Fresno, CA', 'Las Vegas, NV', 18, 33100, 'Packaged salads, 34°F', 'delivered', t0 - interval '66 hours', t0 - interval '38 hours', t0 - interval '38 hours', null, null, 'K. Okafor', 'R-07', 1980, 'J. Mendez', 'Set point 34°F', t0 - interval '38 hours'),
    (p_ws, 'KF-48236', 'PO 77140', 'C-1042', 'LTL', 'Memphis, TN', 'Louisville, KY', 4, 1900, 'Home goods, boxed', 'booked', t0 + interval '23 hours', t0 + interval '53 hours', null, null, null, null, null, 410, null, '', t0 - interval '5 hours');

  insert into kestrel.events (ws, pro, at, location, kind, detail) values
    (p_ws, 'KF-48213', t0 - interval '26 hours' + interval '20 minutes', 'Memphis, TN', 'pickup', 'Picked up, 22 pallets, seal 0448127'),
    (p_ws, 'KF-48213', t0 - interval '13 hours', 'Nashville, TN', 'transit', 'In transit'),
    (p_ws, 'KF-48213', t0 - interval '4 hours', 'Bowling Green, KY', 'delay', 'Held: I-65 closed northbound for ice. Driver parked safely. New ETA tomorrow evening'),
    (p_ws, 'KF-48219', t0 - interval '22 hours', 'Memphis, TN', 'pickup', 'Picked up, 6 pallets'),
    (p_ws, 'KF-48219', t0 - interval '8 hours', 'Nashville, TN terminal', 'transit', 'Departed terminal, linehaul to Pittsburgh'),
    (p_ws, 'KF-48226', t0 - interval '25 hours' + interval '20 minutes', 'Grand Rapids, MI', 'pickup', 'Picked up, 14 pallets'),
    (p_ws, 'KF-48226', t0 - interval '6 hours', 'Charleston, WV', 'transit', 'In transit, on schedule'),
    (p_ws, 'KF-48207', t0 - interval '72 hours' + interval '10 minutes', 'Salt Lake City, UT', 'pickup', 'Picked up, 9 pieces'),
    (p_ws, 'KF-48207', t0 - interval '21 hours', 'Boise, ID', 'delivered', 'Delivered. Signed by R. Castillo. 9 of 9 pieces, no exceptions noted'),
    (p_ws, 'KF-48211', t0 - interval '27 hours' + interval '15 minutes', 'Salt Lake City, UT', 'pickup', 'Picked up, 18 pallets'),
    (p_ws, 'KF-48211', t0 - interval '2 hours', 'Reno, NV', 'transit', 'Out for delivery'),
    (p_ws, 'KF-48231', t0 - interval '17 hours' + interval '30 minutes', 'Fresno, CA', 'pickup', 'Picked up, 20 pallets, set point 34°F, pulp temp 33°F'),
    (p_ws, 'KF-48231', t0 - interval '6 hours', 'Barstow, CA', 'transit', 'In transit, reefer 34°F'),
    (p_ws, 'KF-48231', t0 - interval '1 hour', 'Kingman, AZ', 'exception', 'Reefer alarm: unit read 41°F for 25 minutes. Driver reset the unit, now 35°F. Reefer download requested'),
    (p_ws, 'KF-48202', t0 - interval '66 hours' + interval '20 minutes', 'Fresno, CA', 'pickup', 'Picked up, 18 pallets'),
    (p_ws, 'KF-48202', t0 - interval '38 hours', 'Las Vegas, NV', 'delivered', 'Delivered. Signed by J. Mendez. 18 of 18 pallets. Consignee noted 2 cartons crushed on pallet 7');

  -- A realistic book of other loads: delivered history, loads on the road, and upcoming pickups.
  for cust in select * from kestrel.customers where ws = p_ws order by id loop
    for n in 1..5 loop
      i := i + 1;
      v_pro := 'KF-' || (47000 + i * 7);
      dest := dests[(i * 7) % array_length(dests, 1) + 1];
      continue when dest = cust.city;
      st := case when n <= 3 then 'delivered' when n = 4 then (array['in_transit', 'in_transit', 'picked_up', 'out_for_delivery'])[i % 4 + 1] else 'booked' end;
      pick := case when n <= 3 then t0 - make_interval(days => 3 + (n * 6) + (i % 4)) when n = 4 then t0 - make_interval(hours => 8 + (i % 20)) else t0 + make_interval(hours => 18 + (i % 4) * 24) end;
      eta := pick + make_interval(hours => 20 + (i % 3) * 14);
      insert into kestrel.shipments (ws, pro, po, customer_id, mode, origin, destination, pieces, weight_lb, commodity, status, pickup_at, eta, delivered_at, delivery_window, driver, truck, rate, pod_signed_by, updated_at)
      values (p_ws, v_pro, 'PO ' || (60000 + i * 37), cust.id, case when cust.id in ('C-1120', 'C-1166') then 'Reefer' when i % 3 = 0 then 'LTL' else 'FTL' end,
        cust.city, dest, 4 + (i * 5) % 22, 3000 + (i * 2917) % 38000,
        case cust.id when 'C-1042' then 'Home goods, boxed' when 'C-1077' then 'Cabinets, crated' when 'C-1103' then 'Camping gear' when 'C-1120' then 'Packaged produce, 34°F' when 'C-1138' then 'Paper rolls' when 'C-1151' then 'Auto parts, palletized' else 'Canned beer, 38°F' end,
        st, pick, eta, case when st = 'delivered' then eta + make_interval(mins => (i % 5) * 25 - 40) end,
        case when st <> 'delivered' then to_char(eta at time zone 'America/New_York', 'Dy FMMon FMDD') || ', 8 am to 4 pm' end,
        drivers[i % 8 + 1], 'T-' || (100 + i * 11), 600 + (i * 389) % 2400, case when st = 'delivered' then (array['A. Ruiz', 'B. Chen', 'C. Doyle', 'D. Patel'])[i % 4 + 1] end,
        case when st = 'delivered' then eta else now() - make_interval(hours => i % 9) end);
      if st <> 'booked' then
        insert into kestrel.events (ws, pro, at, location, kind, detail) values (p_ws, v_pro, pick + interval '25 minutes', cust.city, 'pickup', 'Picked up');
      end if;
      if st in ('in_transit', 'out_for_delivery', 'delivered') then
        insert into kestrel.events (ws, pro, at, location, kind, detail) values (p_ws, v_pro, pick + (eta - pick) / 2, 'En route', 'transit', 'In transit, on schedule');
      end if;
      if st = 'delivered' then
        insert into kestrel.events (ws, pro, at, location, kind, detail) select p_ws, v_pro, s.delivered_at, dest, 'delivered', 'Delivered. Signed by ' || s.pod_signed_by from kestrel.shipments s where s.ws = p_ws and s.pro = v_pro;
      end if;
    end loop;
  end loop;

  -- Policies the agent reads. Ops can edit them in Settings.
  insert into kestrel.policies (ws, topic, title, body) values
    (p_ws, 'claims', 'Cargo claims', 'Report visible damage on the proof of delivery at delivery. Concealed damage must be reported within 5 days of delivery. File a claim within 9 months with the PRO number, photos of the damage, the commercial invoice showing the value, and a copy of the signed proof of delivery. Claims are acknowledged within 2 business days and decided within 30 days.'),
    (p_ws, 'appointment_changes', 'Delivery appointment changes', 'Delivery appointment changes are free when requested at least 24 hours before the current appointment. Changes inside 24 hours are made if the carrier can, and may carry a $150 redelivery fee. Ops confirms the new window with the consignee before it is final.'),
    (p_ws, 'address_changes', 'Address changes after pickup', 'Changing the delivery address after pickup is a reconsignment. It needs a written request from the bill-to customer, carries a $95 reconsignment fee plus any added miles at the contract rate, and is only done after ops confirms the new rate with the customer in writing. The agent cannot change addresses.'),
    (p_ws, 'temperature_alarms', 'Reefer temperature alarms', 'The driver checks the unit and resets it, and ops requests a reefer download (a full temperature log) within 2 hours. The customer gets the download report. The consignee may inspect product at delivery and note any issue on the proof of delivery. Kestrel never tells a customer the product is fine before the download is reviewed.'),
    (p_ws, 'quotes', 'Quotes', 'Quotes are valid for 7 days. Dry van FTL is priced per mile, reefer carries a premium, and LTL is priced per pallet with a minimum. A fuel surcharge applies to linehaul. Liftgate and inside delivery are extra. Quotes need origin and destination city, pallet count, weight and pickup date.'),
    (p_ws, 'shipment_privacy', 'Shipment privacy', 'Shipment details are only shared with contacts of the customer who booked the shipment. Requests from anyone else get a polite reply that we cannot share details and that they should ask the shipper or consignee.'),
    (p_ws, 'proof_of_delivery', 'Proof of delivery', 'Signed proof of delivery is available for every delivered load in the customer portal within 1 hour of delivery. Ops can email it on request to contacts of the customer who booked the load.');

  -- Inbox: new emails waiting for the agent, plus older threads ops already answered.
  insert into kestrel.conversations (ws, subject, from_name, from_email, customer_id, pro, status, assigned_to, tags, created_at, last_at) values
    (p_ws, 'Where is PO 77120?', 'Dana Whitfield', 'dana.whitfield@brightwellhome.example', 'C-1042', 'KF-48213', 'open', null, '{tracking}', t0 - interval '18 minutes', t0 - interval '18 minutes'),
    (p_ws, 'Move Thursday delivery to Friday morning', 'Marcus Bell', 'mbell@harlowcabinet.example', 'C-1077', 'KF-48226', 'open', null, '{appointment}', t0 - interval '55 minutes', t0 - interval '55 minutes'),
    (p_ws, 'POD for KF-48207', 'Priya Raman', 'priya@summitoutdoor.example', 'C-1103', 'KF-48207', 'open', 'Jordan Kim', '{pod}', t0 - interval '90 minutes', t0 - interval '90 minutes'),
    (p_ws, 'Reefer alarm on our Phoenix load?', 'Luis Ortega', 'l.ortega@pinecrestfoods.example', 'C-1120', 'KF-48231', 'open', null, '{reefer}', t0 - interval '30 minutes', t0 - interval '30 minutes'),
    (p_ws, 'Damaged cartons, Las Vegas delivery', 'Luis Ortega', 'l.ortega@pinecrestfoods.example', 'C-1120', 'KF-48202', 'open', null, '{claim}', t0 - interval '2 hours 10 minutes', t0 - interval '2 hours 10 minutes'),
    (p_ws, 'Status of KF-48213', 'Kevin Marsh', 'kevin.marsh@quickmail.example', null, null, 'open', null, '{}', t0 - interval '5 minutes', t0 - interval '5 minutes'),
    (p_ws, 'New delivery address for PO 77131', 'Dana Whitfield', 'dana.whitfield@brightwellhome.example', 'C-1042', 'KF-48219', 'open', null, '{address}', t0 - interval '1 hour 50 minutes', t0 - interval '1 hour 50 minutes'),
    (p_ws, 'Quote: 12 pallets Dallas to Denver', 'Ellie Grant', 'egrant@northfieldtile.example', null, null, 'open', null, '{quote}', t0 - interval '3 hours 45 minutes', t0 - interval '3 hours 45 minutes'),
    (p_ws, 'Pickup tomorrow confirmed?', 'Victor Lang', 'vlang@meridianauto.example', 'C-1151', null, 'done', 'Jordan Kim', '{pickup}', t0 - interval '1 day 3 hours', t0 - interval '1 day 2 hours'),
    (p_ws, 'Invoice copy for September loads', 'Janelle Price', 'jprice@oakridgepaper.example', 'C-1138', null, 'done', 'Jordan Kim', '{billing}', t0 - interval '2 days', t0 - interval '1 day 20 hours'),
    (p_ws, 'Thanks for the quick delivery', 'Sasha Klein', 'sasha@riverbendbrew.example', 'C-1166', null, 'done', 'Jordan Kim', '{}', t0 - interval '3 days', t0 - interval '3 days');

  insert into kestrel.messages (ws, conversation_id, direction, author, body, at)
  select p_ws, c.id, 'in', c.from_name, v.body, c.created_at
  from kestrel.conversations c join (values
    ('Where is PO 77120?', E'Hi team,\n\nOur Columbus DC was told PO 77120 would arrive tomorrow afternoon. The tracking page hasn''t moved since this morning. Is it still on time? Our receiving crew needs to know by end of day.\n\nThanks,\nDana Whitfield\nBrightwell Home Goods'),
    ('Move Thursday delivery to Friday morning', E'Hello,\n\nOur Raleigh dock is closed tomorrow for an inspection. Can you move the delivery for PO 4471-B to the day after, between 8 and 11 am? Same contact, Tom on Dock 3.\n\nMarcus'),
    ('POD for KF-48207', E'Hi, can you send proof of delivery for KF-48207 to Boise? Our customer says they never got it.\n\nPriya Raman\nSummit Outdoor Supply'),
    ('Reefer alarm on our Phoenix load?', E'Luis here from Pinecrest. Our tracking shows an alert on the Phoenix load (PF-90218). That''s fresh produce. What happened and is the product OK?'),
    ('Damaged cartons, Las Vegas delivery', E'Hi,\n\nOur Las Vegas store says 2 cartons were crushed on the delivery for PF-90177. Each carton is worth $86. How do we file a claim?\n\nLuis'),
    ('Status of KF-48213', E'Hey, I''m checking on KF-48213 going to Columbus. What''s in the load and when will it get there? Need the receiving contact too.\n\nKevin'),
    ('New delivery address for PO 77131', E'Hi again,\n\nPlease deliver PO 77131 to our new warehouse at 2200 Industrial Pkwy, Cranberry Township, PA instead of Pittsburgh. Thanks!\n\nDana'),
    ('Quote: 12 pallets Dallas to Denver', E'Hi Kestrel,\n\nWe need a quote for 12 pallets of floor tile, about 14,000 lb, Dallas TX to Denver CO, pickup next Tuesday. Liftgate needed at delivery.\n\nEllie Grant\nNorthfield Tile'),
    ('Pickup tomorrow confirmed?', E'Can you confirm the pickup tomorrow at our Indianapolis dock, 9 am? 16 pallets of brake parts.\n\nVictor'),
    ('Invoice copy for September loads', E'Hi, could you resend invoice copies for our September loads? Our AP team misplaced them.\n\nJanelle'),
    ('Thanks for the quick delivery', E'Just wanted to say thanks, the Denver load came in early and the driver was great.\n\nSasha')
  ) as v(subject, body) on v.subject = c.subject where c.ws = p_ws;

  insert into kestrel.messages (ws, conversation_id, direction, author, body, at)
  select p_ws, c.id, 'out', 'Jordan Kim', v.body, c.last_at
  from kestrel.conversations c join (values
    ('Pickup tomorrow confirmed?', E'Hi Victor,\n\nConfirmed. M. Alvarez will be at your Indianapolis dock at 9 am tomorrow with a 53'' dry van for the 16 pallets.\n\nKestrel Ops'),
    ('Invoice copy for September loads', E'Hi Janelle,\n\nAttached are the invoice copies for your four September loads. Let us know if anything else is missing.\n\nKestrel Ops'),
    ('Thanks for the quick delivery', E'Thanks Sasha, I''ll pass that on to the driver. Appreciate you letting us know.\n\nKestrel Ops')
  ) as v(subject, body) on v.subject = c.subject where c.ws = p_ws;

  insert into kestrel.claims (ws, number, pro, customer_id, kind, description, amount, status, opened_at, updated_at)
  select p_ws, 3101, s.pro, s.customer_id, 'damage', '3 crated cabinets with cracked corners, noted on the POD.', 1260, 'investigating', t0 - interval '12 days', t0 - interval '4 days'
  from kestrel.shipments s where s.ws = p_ws and s.customer_id = 'C-1077' and s.status = 'delivered' order by s.pickup_at limit 1;
  insert into kestrel.claims (ws, number, pro, customer_id, kind, description, amount, status, opened_at, updated_at)
  select p_ws, 3094, s.pro, s.customer_id, 'shortage', '1 pallet short on delivery, found at the Nashville terminal and redelivered.', 0, 'denied', t0 - interval '30 days', t0 - interval '22 days'
  from kestrel.shipments s where s.ws = p_ws and s.customer_id = 'C-1138' and s.status = 'delivered' order by s.pickup_at limit 1;

  insert into kestrel.quotes (ws, number, customer_id, company, contact_email, origin, destination, mode, pallets, weight_lb, pickup_date, accessorials, miles, linehaul, fuel, extras, total, status, created_at) values
    (p_ws, 7012, 'C-1151', 'Meridian Auto Parts', 'vlang@meridianauto.example', 'Indianapolis, IN', 'Atlanta, GA', 'FTL', 22, 30500, (t0 - interval '9 days')::date, '{}', 548, 1342.60, 241.67, 0, 1584.27, 'won', t0 - interval '12 days'),
    (p_ws, 7018, 'C-1138', 'Oakridge Paper Co.', 'jprice@oakridgepaper.example', 'Atlanta, GA', 'Charlotte, NC', 'LTL', 6, 7200, (t0 + interval '2 days')::date, '{liftgate}', 251, 540.00, 97.20, 75, 712.20, 'sent', t0 - interval '1 day'),
    (p_ws, 7009, null, 'Lakeshore Furniture', 'buying@lakeshorefurn.example', 'Chicago, IL', 'Dallas, TX', 'FTL', 24, 36000, (t0 - interval '15 days')::date, '{}', 1025, 2511.25, 452.03, 0, 2963.28, 'lost', t0 - interval '18 days');

  insert into kestrel.audit_log (ws, at, actor, kind, summary, conversation_id)
  select p_ws, c.last_at, 'Jordan Kim', 'replied', 'Replied by hand to "' || c.subject || '"', c.id from kestrel.conversations c where c.ws = p_ws and c.status = 'done';
end $$;
