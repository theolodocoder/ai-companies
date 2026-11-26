-- Tallyhouse Accounting: invoice and receipt extraction with validation and a review queue.
create schema if not exists tallyhouse;

create table tallyhouse.workspaces (id uuid primary key, created_at timestamptz not null default now());

create table tallyhouse.documents (
  ws uuid not null references tallyhouse.workspaces on delete cascade,
  id bigint generated always as identity primary key,
  filename text not null,
  mime text not null check (mime in ('application/pdf', 'image/png', 'image/jpeg', 'image/webp')),
  size int not null check (size <= 4194304),
  bytes bytea not null,
  uploaded_at timestamptz not null default now(),
  status text not null default 'processing' check (status in ('processing', 'needs_review', 'approved', 'failed')),
  data jsonb,                    -- extracted values, edited by the reviewer
  confidence jsonb,              -- the model's confidence per field, 0 to 1
  issues jsonb not null default '[]',  -- validation problems: [{field, message}]
  error text,
  model text,
  ms int,
  approved_at timestamptz,
  approved_by text,
  edited_fields text[] not null default '{}'
);
create index on tallyhouse.documents (ws, uploaded_at desc);
alter table tallyhouse.workspaces enable row level security;
alter table tallyhouse.documents enable row level security;

create or replace function tallyhouse.ensure_workspace(p_ws uuid) returns void language plpgsql as $$
declare tpl uuid := '00000000-0000-0000-0000-000000000000';
begin
  if exists (select 1 from tallyhouse.workspaces where id = p_ws) then return; end if;
  delete from tallyhouse.workspaces where id <> tpl and created_at < now() - interval '3 days';
  insert into tallyhouse.workspaces (id) values (p_ws) on conflict do nothing;
  insert into tallyhouse.documents (ws, filename, mime, size, bytes, uploaded_at, status, data, confidence, issues, error, model, ms)
    select p_ws, filename, mime, size, bytes, now() - (max(uploaded_at) over () - uploaded_at), status, data, confidence, issues, error, model, ms
    from tallyhouse.documents where ws = tpl order by id;
end $$;

insert into tallyhouse.workspaces (id) values ('00000000-0000-0000-0000-000000000000');
