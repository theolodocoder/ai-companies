-- Kestrel Freight Lines: ops agent that reads customer emails, uses tools, and waits for a human to approve writes.
-- Every visitor gets a private copy of the sample data (a workspace). Template rows live under the zero workspace.
create schema if not exists kestrel;

create table kestrel.workspaces (id uuid primary key, created_at timestamptz not null default now());

create table kestrel.customers (
  ws uuid not null references kestrel.workspaces on delete cascade,
  id text not null,
  company text not null,
  contact text not null,
  email text not null,
  primary key (ws, id)
);

create table kestrel.shipments (
  ws uuid not null references kestrel.workspaces on delete cascade,
  pro text not null,                       -- Kestrel's tracking number, e.g. KF-48213
  po text,                                 -- customer's purchase order
  customer_id text not null,
  mode text not null check (mode in ('FTL', 'LTL', 'Reefer')),
  origin text not null,
  destination text not null,
  pieces int not null,
  weight_lb int not null,
  status text not null check (status in ('booked', 'picked_up', 'in_transit', 'delayed', 'out_for_delivery', 'delivered', 'exception')),
  pickup_at timestamptz not null,
  eta timestamptz not null,
  delivery_window text,                    -- appointment agreed with the consignee
  delivery_contact text,
  notes text not null default '',
  updated_at timestamptz not null default now(),
  primary key (ws, pro),
  foreign key (ws, customer_id) references kestrel.customers (ws, id) on delete cascade
);

create table kestrel.events (
  ws uuid not null references kestrel.workspaces on delete cascade,
  pro text not null,
  at timestamptz not null,
  location text not null,
  detail text not null,
  foreign key (ws, pro) references kestrel.shipments (ws, pro) on delete cascade
);
create index on kestrel.events (ws, pro, at);

create table kestrel.emails (
  ws uuid not null references kestrel.workspaces on delete cascade,
  id text not null,
  from_name text not null,
  from_email text not null,
  subject text not null,
  body text not null,
  received_at timestamptz not null,
  status text not null default 'new' check (status in ('new', 'needs_approval', 'replied', 'closed')),
  primary key (ws, id)
);

create table kestrel.runs (
  ws uuid not null references kestrel.workspaces on delete cascade,
  id bigint generated always as identity primary key,
  email_id text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running', 'done', 'failed')),
  steps jsonb not null default '[]',
  summary text
);
create index on kestrel.runs (ws, email_id);

-- Writes the agent wants to make. Nothing happens until a person approves.
create table kestrel.actions (
  ws uuid not null references kestrel.workspaces on delete cascade,
  id bigint generated always as identity primary key,
  run_id bigint not null references kestrel.runs on delete cascade,
  email_id text not null,
  kind text not null check (kind in ('send_reply', 'update_shipment')),
  payload jsonb not null,
  reason text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  decided_at timestamptz,
  decided_by text
);

create table kestrel.sent (
  ws uuid not null references kestrel.workspaces on delete cascade,
  id bigint generated always as identity primary key,
  email_id text not null,
  to_email text not null,
  subject text not null,
  body text not null,
  sent_at timestamptz not null default now()
);

create table kestrel.audit_log (
  ws uuid not null references kestrel.workspaces on delete cascade,
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor text not null,                     -- 'agent', 'system' or the person's name
  kind text not null,                      -- tool_call, proposed, approved, rejected, executed, run_started, run_finished
  summary text not null,
  data jsonb not null default '{}',
  run_id bigint,
  email_id text
);
create index on kestrel.audit_log (ws, at desc);

do $$ declare t text; begin
  foreach t in array array['workspaces','customers','shipments','events','emails','runs','actions','sent','audit_log'] loop
    execute format('alter table kestrel.%I enable row level security', t);
  end loop;
end $$;

-- Copies the template into a new workspace, shifting every timestamp so the story is always "now".
create or replace function kestrel.ensure_workspace(p_ws uuid) returns void language plpgsql as $$
declare
  tpl uuid := '00000000-0000-0000-0000-000000000000';
  shift interval := date_trunc('hour', now()) - timestamptz '2026-01-15 15:00:00+00';
begin
  if exists (select 1 from kestrel.workspaces where id = p_ws) then return; end if;
  delete from kestrel.workspaces where id <> tpl and created_at < now() - interval '3 days';
  insert into kestrel.workspaces (id) values (p_ws) on conflict do nothing;
  insert into kestrel.customers select p_ws, id, company, contact, email from kestrel.customers where ws = tpl;
  insert into kestrel.shipments select p_ws, pro, po, customer_id, mode, origin, destination, pieces, weight_lb, status,
    pickup_at + shift, eta + shift, delivery_window, delivery_contact, notes, updated_at + shift from kestrel.shipments where ws = tpl;
  insert into kestrel.events select p_ws, pro, at + shift, location, detail from kestrel.events where ws = tpl;
  insert into kestrel.emails select p_ws, id, from_name, from_email, subject, body, received_at + shift, status from kestrel.emails where ws = tpl;
end $$;

-- ---------- template data (the story is set at 2026-01-15 15:00 UTC, shifted to now on copy) ----------
insert into kestrel.workspaces (id) values ('00000000-0000-0000-0000-000000000000');

insert into kestrel.customers values
  ('00000000-0000-0000-0000-000000000000', 'C-1042', 'Brightwell Home Goods', 'Dana Whitfield', 'dana.whitfield@brightwellhome.example'),
  ('00000000-0000-0000-0000-000000000000', 'C-1077', 'Harlow Cabinet Co.', 'Marcus Bell', 'mbell@harlowcabinet.example'),
  ('00000000-0000-0000-0000-000000000000', 'C-1103', 'Summit Outdoor Supply', 'Priya Raman', 'priya@summitoutdoor.example'),
  ('00000000-0000-0000-0000-000000000000', 'C-1120', 'Pinecrest Foods', 'Luis Ortega', 'l.ortega@pinecrestfoods.example');

insert into kestrel.shipments (ws, pro, po, customer_id, mode, origin, destination, pieces, weight_lb, status, pickup_at, eta, delivery_window, delivery_contact, notes, updated_at) values
  ('00000000-0000-0000-0000-000000000000', 'KF-48213', 'PO 77120', 'C-1042', 'FTL', 'Memphis, TN', 'Columbus, OH', 22, 38400, 'delayed', '2026-01-14 13:00+00', '2026-01-16 20:00+00', 'Jan 16, 1 pm to 4 pm', 'Receiving desk (614) 555-0182', '', '2026-01-15 11:20+00'),
  ('00000000-0000-0000-0000-000000000000', 'KF-48219', 'PO 77131', 'C-1042', 'LTL', 'Memphis, TN', 'Pittsburgh, PA', 6, 4100, 'in_transit', '2026-01-14 16:00+00', '2026-01-17 17:00+00', null, null, '', '2026-01-15 06:40+00'),
  ('00000000-0000-0000-0000-000000000000', 'KF-48226', 'PO 4471-B', 'C-1077', 'LTL', 'Grand Rapids, MI', 'Raleigh, NC', 14, 9800, 'in_transit', '2026-01-14 14:30+00', '2026-01-16 15:00+00', 'Thu Jan 16, 8 am to 12 pm', 'Dock 3, Tom (919) 555-0144', '', '2026-01-15 09:10+00'),
  ('00000000-0000-0000-0000-000000000000', 'KF-48207', 'SO-22918', 'C-1103', 'LTL', 'Salt Lake City, UT', 'Boise, ID', 9, 2650, 'delivered', '2026-01-12 15:00+00', '2026-01-14 18:00+00', 'Jan 14, 9 am to 5 pm', null, '', '2026-01-14 17:42+00'),
  ('00000000-0000-0000-0000-000000000000', 'KF-48211', 'SO-22931', 'C-1103', 'FTL', 'Salt Lake City, UT', 'Reno, NV', 18, 31200, 'out_for_delivery', '2026-01-14 12:00+00', '2026-01-15 19:00+00', 'Jan 15, 12 pm to 3 pm', null, '', '2026-01-15 13:05+00'),
  ('00000000-0000-0000-0000-000000000000', 'KF-48231', 'PF-90218', 'C-1120', 'Reefer', 'Fresno, CA', 'Phoenix, AZ', 20, 36000, 'exception', '2026-01-14 22:00+00', '2026-01-15 23:00+00', 'Jan 15, 6 pm to 11 pm', 'Cold dock, Ana (602) 555-0119', 'Set point 34°F', '2026-01-15 14:15+00'),
  ('00000000-0000-0000-0000-000000000000', 'KF-48202', 'PF-90177', 'C-1120', 'Reefer', 'Fresno, CA', 'Las Vegas, NV', 18, 33100, 'delivered', '2026-01-11 21:00+00', '2026-01-13 02:00+00', 'Jan 12, 6 pm to 11 pm', null, 'Set point 34°F', '2026-01-13 01:30+00'),
  ('00000000-0000-0000-0000-000000000000', 'KF-48236', 'PO 77140', 'C-1042', 'LTL', 'Memphis, TN', 'Louisville, KY', 4, 1900, 'booked', '2026-01-16 14:00+00', '2026-01-17 20:00+00', null, null, '', '2026-01-15 10:00+00');

insert into kestrel.events (ws, pro, at, location, detail) values
  ('00000000-0000-0000-0000-000000000000', 'KF-48213', '2026-01-14 13:20+00', 'Memphis, TN', 'Picked up, 22 pallets, seal 0448127'),
  ('00000000-0000-0000-0000-000000000000', 'KF-48213', '2026-01-15 02:10+00', 'Nashville, TN', 'In transit'),
  ('00000000-0000-0000-0000-000000000000', 'KF-48213', '2026-01-15 11:20+00', 'Bowling Green, KY', 'Held: I-65 closed northbound for ice. Driver parked safely. New ETA Jan 16, 8 pm'),
  ('00000000-0000-0000-0000-000000000000', 'KF-48219', '2026-01-14 16:30+00', 'Memphis, TN', 'Picked up, 6 pallets'),
  ('00000000-0000-0000-0000-000000000000', 'KF-48219', '2026-01-15 06:40+00', 'Nashville, TN terminal', 'Departed terminal, linehaul to Pittsburgh'),
  ('00000000-0000-0000-0000-000000000000', 'KF-48226', '2026-01-14 14:50+00', 'Grand Rapids, MI', 'Picked up, 14 pallets'),
  ('00000000-0000-0000-0000-000000000000', 'KF-48226', '2026-01-15 09:10+00', 'Charleston, WV', 'In transit, on schedule'),
  ('00000000-0000-0000-0000-000000000000', 'KF-48207', '2026-01-12 15:10+00', 'Salt Lake City, UT', 'Picked up, 9 pieces'),
  ('00000000-0000-0000-0000-000000000000', 'KF-48207', '2026-01-14 17:42+00', 'Boise, ID', 'Delivered. Signed by R. Castillo. 9 of 9 pieces, no exceptions noted'),
  ('00000000-0000-0000-0000-000000000000', 'KF-48211', '2026-01-14 12:15+00', 'Salt Lake City, UT', 'Picked up, 18 pallets'),
  ('00000000-0000-0000-0000-000000000000', 'KF-48211', '2026-01-15 13:05+00', 'Reno, NV', 'Out for delivery'),
  ('00000000-0000-0000-0000-000000000000', 'KF-48231', '2026-01-14 22:30+00', 'Fresno, CA', 'Picked up, 20 pallets, set point 34°F, pulp temp 33°F'),
  ('00000000-0000-0000-0000-000000000000', 'KF-48231', '2026-01-15 09:00+00', 'Barstow, CA', 'In transit, reefer 34°F'),
  ('00000000-0000-0000-0000-000000000000', 'KF-48231', '2026-01-15 14:15+00', 'Kingman, AZ', 'Reefer alarm: unit read 41°F for 25 minutes. Driver reset the unit, now 35°F. Reefer download requested'),
  ('00000000-0000-0000-0000-000000000000', 'KF-48202', '2026-01-11 21:20+00', 'Fresno, CA', 'Picked up, 18 pallets'),
  ('00000000-0000-0000-0000-000000000000', 'KF-48202', '2026-01-13 01:30+00', 'Las Vegas, NV', 'Delivered. Signed by J. Mendez. 18 of 18 pallets. Consignee noted 2 cartons crushed on pallet 7');

insert into kestrel.emails (ws, id, from_name, from_email, subject, body, received_at) values
  ('00000000-0000-0000-0000-000000000000', 'E-301', 'Dana Whitfield', 'dana.whitfield@brightwellhome.example', 'Where is PO 77120?',
   E'Hi team,\n\nOur Columbus DC was told PO 77120 would arrive tomorrow afternoon. The tracking page hasn''t moved since this morning. Is it still on time? Our receiving crew needs to know by end of day.\n\nThanks,\nDana Whitfield\nBrightwell Home Goods', '2026-01-15 14:42+00'),
  ('00000000-0000-0000-0000-000000000000', 'E-302', 'Marcus Bell', 'mbell@harlowcabinet.example', 'Move Thursday delivery to Friday morning',
   E'Hello,\n\nOur Raleigh dock is closed Thursday for an inspection. Can you move the delivery for PO 4471-B to Friday between 8 and 11 am? Same contact, Tom on Dock 3.\n\nMarcus', '2026-01-15 14:05+00'),
  ('00000000-0000-0000-0000-000000000000', 'E-303', 'Priya Raman', 'priya@summitoutdoor.example', 'POD for KF-48207',
   E'Hi, can you send proof of delivery for KF-48207 to Boise? Our customer says they never got it.\n\nPriya Raman\nSummit Outdoor Supply', '2026-01-15 13:30+00'),
  ('00000000-0000-0000-0000-000000000000', 'E-304', 'Luis Ortega', 'l.ortega@pinecrestfoods.example', 'Reefer alarm on our Phoenix load?',
   E'Luis here from Pinecrest. Our tracking shows an alert on the Phoenix load (PF-90218). That''s fresh produce. What happened and is the product OK?', '2026-01-15 14:30+00'),
  ('00000000-0000-0000-0000-000000000000', 'E-305', 'Luis Ortega', 'l.ortega@pinecrestfoods.example', 'Damaged cartons, Las Vegas delivery',
   E'Hi,\n\nOur Las Vegas store says 2 cartons were crushed on the delivery for PF-90177. How do we file a claim?\n\nLuis', '2026-01-15 12:50+00'),
  ('00000000-0000-0000-0000-000000000000', 'E-306', 'Kevin Marsh', 'kevin.marsh@quickmail.example', 'Status of KF-48213',
   E'Hey, I''m checking on KF-48213 going to Columbus. What''s in the load and when will it get there? Need the receiving contact too.\n\nKevin', '2026-01-15 14:55+00'),
  ('00000000-0000-0000-0000-000000000000', 'E-307', 'Dana Whitfield', 'dana.whitfield@brightwellhome.example', 'New delivery address for PO 77131',
   E'Hi again,\n\nPlease deliver PO 77131 to our new warehouse at 2200 Industrial Pkwy, Cranberry Township, PA instead of Pittsburgh. Thanks!\n\nDana', '2026-01-15 13:10+00'),
  ('00000000-0000-0000-0000-000000000000', 'E-308', 'Ellie Grant', 'egrant@northfieldtile.example', 'Quote: 12 pallets Dallas to Denver',
   E'Hi Kestrel,\n\nWe need a quote for 12 pallets of floor tile, about 14,000 lb, Dallas TX to Denver CO, pickup next Tuesday. Liftgate not needed.\n\nEllie Grant\nNorthfield Tile', '2026-01-15 11:15+00');
