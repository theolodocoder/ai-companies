-- Tallyhouse Accounting: AP automation for a bookkeeping firm. Clients, documents with AI extraction,
-- vendor rules, duplicate checks, bank-feed matching, receipt requests, exports and a client portal.
-- The template workspace (all zeros) is filled by apps/ledger/scripts/seed-template.ts; visitors get a copy.
create schema if not exists tallyhouse;

create table tallyhouse.workspaces (
  id uuid primary key,
  created_at timestamptz not null default now(),
  min_confidence numeric not null default 0.8,
  auto_approve boolean not null default true          -- clean documents (no issues) skip the review queue
);

create table tallyhouse.clients (
  ws uuid not null references tallyhouse.workspaces on delete cascade,
  id text not null, name text not null, industry text not null, contact text not null, email text not null, city text not null, since date not null,
  primary key (ws, id)
);

-- Vendor rules: learned when a bookkeeper corrects a category, applied on the next document from that vendor.
create table tallyhouse.vendors (
  ws uuid not null references tallyhouse.workspaces on delete cascade,
  client_id text not null, key text not null, name text not null,
  category text, auto_approve boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (ws, client_id, key)
);

-- File bytes, stored once by content hash and shared by every workspace that references them.
create table tallyhouse.files (
  sha text primary key, mime text not null check (mime in ('application/pdf', 'image/png', 'image/jpeg', 'image/webp')),
  size int not null check (size <= 4194304), bytes bytea not null, created_at timestamptz not null default now()
);

create table tallyhouse.documents (
  ws uuid not null references tallyhouse.workspaces on delete cascade,
  id int not null, client_id text not null,
  file_sha text not null references tallyhouse.files, filename text not null, mime text not null, size int not null,
  source text not null default 'upload' check (source in ('upload', 'email', 'portal', 'history')),
  uploaded_by text not null, uploaded_at timestamptz not null default now(),
  status text not null default 'queued' check (status in ('queued', 'processing', 'needs_review', 'approved', 'exported', 'failed')),
  data jsonb, confidence jsonb, issues jsonb not null default '[]', error text, model text, ms int,
  approved_at timestamptz, approved_by text, edited_fields text[] not null default '{}',
  duplicate_of int, rule_applied text, export_id int,
  primary key (ws, id)
);
create index on tallyhouse.documents (ws, client_id, uploaded_at desc);

create table tallyhouse.transactions (
  ws uuid not null references tallyhouse.workspaces on delete cascade,
  id int not null, client_id text not null, posted date not null, description text not null,
  amount numeric(12,2) not null, account text not null, document_id int,
  status text not null default 'unmatched' check (status in ('unmatched', 'matched', 'requested', 'ignored')),
  primary key (ws, id)
);

create table tallyhouse.receipt_requests (
  ws uuid not null references tallyhouse.workspaces on delete cascade,
  id int not null, client_id text not null, transaction_id int not null, message text not null,
  status text not null default 'open' check (status in ('open', 'done')),
  created_at timestamptz not null default now(), done_at timestamptz,
  primary key (ws, id)
);

create table tallyhouse.exports (
  ws uuid not null references tallyhouse.workspaces on delete cascade,
  id int not null, client_id text not null, created_at timestamptz not null default now(),
  format text not null, doc_count int not null, total numeric(12,2) not null, by_user text not null,
  primary key (ws, id)
);

create table tallyhouse.audit_log (
  ws uuid not null references tallyhouse.workspaces on delete cascade,
  id bigint generated always as identity primary key,
  at timestamptz not null default now(), actor text not null, kind text not null, summary text not null,
  data jsonb not null default '{}', client_id text, document_id int
);
create index on tallyhouse.audit_log (ws, at desc);

do $$ declare t text; begin
  foreach t in array array['workspaces','clients','vendors','files','documents','transactions','receipt_requests','exports','audit_log'] loop
    execute format('alter table tallyhouse.%I enable row level security', t);
  end loop;
end $$;

insert into tallyhouse.workspaces (id) values ('00000000-0000-0000-0000-000000000000');

create or replace function tallyhouse.ensure_workspace(p_ws uuid) returns void language plpgsql as $$
declare tpl uuid := '00000000-0000-0000-0000-000000000000';
begin
  if exists (select 1 from tallyhouse.workspaces where id = p_ws) then return; end if;
  delete from tallyhouse.workspaces where id <> tpl and created_at < now() - interval '3 days';
  -- Files only referenced by deleted workspaces (visitor uploads) go too.
  delete from tallyhouse.files f where not exists (select 1 from tallyhouse.documents d where d.file_sha = f.sha) and f.created_at < now() - interval '1 hour';
  insert into tallyhouse.workspaces (id, min_confidence, auto_approve) select p_ws, min_confidence, auto_approve from tallyhouse.workspaces where id = tpl;
  insert into tallyhouse.clients select p_ws, id, name, industry, contact, email, city, since from tallyhouse.clients where ws = tpl;
  insert into tallyhouse.vendors select p_ws, client_id, key, name, category, auto_approve, created_at from tallyhouse.vendors where ws = tpl;
  insert into tallyhouse.documents select p_ws, id, client_id, file_sha, filename, mime, size, source, uploaded_by, uploaded_at, status, data, confidence, issues, error, model, ms,
    approved_at, approved_by, edited_fields, duplicate_of, rule_applied, export_id from tallyhouse.documents where ws = tpl;
  insert into tallyhouse.transactions select p_ws, id, client_id, posted, description, amount, account, document_id, status from tallyhouse.transactions where ws = tpl;
  insert into tallyhouse.receipt_requests select p_ws, id, client_id, transaction_id, message, status, created_at, done_at from tallyhouse.receipt_requests where ws = tpl;
  insert into tallyhouse.exports select p_ws, id, client_id, created_at, format, doc_count, total, by_user from tallyhouse.exports where ws = tpl;
end $$;
