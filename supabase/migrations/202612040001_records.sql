-- Application documents live in Postgres; photo bytes live only in R2.
-- Access is exclusively through authenticated Netlify server routes.
create table if not exists public.proovpulse_records (
  namespace text not null,
  key text collate "C" not null,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (namespace, key),
  constraint no_photo_documents check (key not like 'images/%')
);
alter table public.proovpulse_records enable row level security;
revoke all on public.proovpulse_records from public, anon, authenticated;
grant select, insert, update, delete on public.proovpulse_records to service_role;
-- No browser policies: even a signed-in browser cannot read another business.
-- The primary-key index supports namespace + key-range prefix pagination.
