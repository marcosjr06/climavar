create table if not exists public.media_check_events (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  session_id   text not null,
  event        text not null,
  input_mode   text,
  modality     text,
  verdict      text,
  score        numeric,
  provider     text,
  latency_ms   integer,
  outcome      text,
  note_id      text,
  prior        text
);

create index if not exists media_check_events_created_at_idx
  on public.media_check_events (created_at desc);
create index if not exists media_check_events_session_idx
  on public.media_check_events (session_id);

grant insert on public.media_check_events to anon, authenticated;
grant all on public.media_check_events to service_role;

alter table public.media_check_events enable row level security;

drop policy if exists "anon may insert events" on public.media_check_events;
create policy "anon may insert events"
  on public.media_check_events
  for insert
  to anon, authenticated
  with check (true);