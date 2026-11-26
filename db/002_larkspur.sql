-- Larkspur Row Residential: RAG help desk over leases, policies and FAQs.
create schema if not exists larkspur;

create table larkspur.chunks (
  id text primary key,                -- e.g. 'lease-7.2'
  doc_id text not null,               -- e.g. 'lease'
  doc_title text not null,
  clause text not null,               -- e.g. '7.2'
  heading text not null,
  body text not null,
  audience text not null check (audience in ('tenant', 'owner', 'all')),
  embedding vector(768),
  tsv tsvector generated always as (to_tsvector('english', heading || ' ' || body)) stored
);
create index on larkspur.chunks using gin (tsv);
alter table larkspur.chunks enable row level security;

-- Every question asked, for the "recent questions" view and spotting gaps in the docs.
create table larkspur.questions (
  id bigint generated always as identity primary key,
  asked_at timestamptz not null default now(),
  audience text not null,
  question text not null,
  abstained boolean not null,
  cited text[] not null default '{}'
);
alter table larkspur.questions enable row level security;

-- Hybrid retrieval: cosine similarity and full-text rank, fused with reciprocal rank fusion.
create or replace function larkspur.search(q_embedding vector(768), q_text text, q_audience text, k int default 6)
returns table (id text, doc_id text, doc_title text, clause text, heading text, body text, similarity float, score float)
language sql stable as $$
  with allowed as (
    select * from larkspur.chunks c where c.audience in ('all', q_audience)
  ),
  -- OR the query terms: natural questions rarely contain every word of a clause.
  semantic as (
    select a.id, 1 - (a.embedding <=> q_embedding) as sim,
           row_number() over (order by a.embedding <=> q_embedding) as r
    from allowed a order by a.embedding <=> q_embedding limit 20
  ),
  keyword as (
    select a.id, row_number() over (order by ts_rank_cd(a.tsv, to_tsquery('english', replace(plainto_tsquery('english', q_text)::text, '&', '|'))) desc) as r
    from allowed a where a.tsv @@ to_tsquery('english', replace(plainto_tsquery('english', q_text)::text, '&', '|')) limit 20
  ),
  fused as (
    select coalesce(s.id, kw.id) as id,
           coalesce(1.0 / (60 + s.r), 0) + coalesce(1.0 / (60 + kw.r), 0) as score
    from semantic s full outer join keyword kw on kw.id = s.id
  )
  select a.id, a.doc_id, a.doc_title, a.clause, a.heading, a.body,
         1 - (a.embedding <=> q_embedding) as similarity, f.score
  from fused f join allowed a on a.id = f.id
  order by f.score desc limit k
$$;
