-- Shared: rate limiting for the public demos.
create extension if not exists vector;

create table if not exists public.rate_hits (
  key text not null,
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (key, window_start)
);
alter table public.rate_hits enable row level security;

-- Fixed-window counter. Returns the hit count in the current window after adding p_cost.
create or replace function public.rl_hit(p_key text, p_window_seconds int, p_cost int default 1)
returns int language plpgsql as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  n int;
begin
  insert into public.rate_hits (key, window_start, hits) values (p_key, w, p_cost)
  on conflict (key, window_start) do update set hits = public.rate_hits.hits + p_cost
  returning hits into n;
  if random() < 0.01 then
    delete from public.rate_hits where window_start < now() - interval '2 days';
  end if;
  return n;
end $$;
