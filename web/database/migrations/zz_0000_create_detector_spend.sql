create table if not exists public.detector_spend (
  id          bigserial primary key,
  at          timestamptz not null default now(),
  provider    text        not null,
  modality    text        not null,
  operations  integer     not null check (operations >= 0)
);

comment on table public.detector_spend is
  'One row per provider call. operations is what the provider itself reported spending, not a request count.';

create index if not exists detector_spend_at_idx on public.detector_spend (at desc);

grant all on public.detector_spend to service_role;
grant usage, select on sequence public.detector_spend_id_seq to service_role;

alter table public.detector_spend enable row level security;
-- No policies on purpose: only the service role (edge function) can read or write.

create or replace function public.detector_usage()
returns table (day_ops bigint, rolling_ops bigint)
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce(sum(operations) filter (
      where at >= date_trunc('day', (now() at time zone 'utc'))
    ), 0)::bigint as day_ops,
    coalesce(sum(operations) filter (
      where at >= now() - interval '30 days'
    ), 0)::bigint as rolling_ops
  from public.detector_spend;
$$;

revoke all on function public.detector_usage() from public;
revoke all on function public.detector_usage() from anon;
revoke all on function public.detector_usage() from authenticated;
grant execute on function public.detector_usage() to service_role;