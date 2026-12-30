-- Run this once in the Supabase SQL editor.
create table if not exists public.reports (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  url         text not null,
  data        jsonb not null
);

create index if not exists reports_url_created_at on public.reports (url, created_at desc);
create index if not exists reports_created_at on public.reports (created_at desc);

-- Row-level security is on with no policies, so browsers can't read or write this
-- table with the publishable key. Only the server, using the secret key, can.
alter table public.reports enable row level security;
revoke all on public.reports from anon, authenticated;
grant select, insert on public.reports to service_role;
