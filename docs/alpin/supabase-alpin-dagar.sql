-- Peak Fitness Alpin: skiddagar (planerade och loggade)
-- Kör i Supabase SQL Editor. Skapar en ny tabell och ändrar inget befintligt.

create table if not exists public.alpin_dagar (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  datum date not null,
  status text not null default 'loggad' check (status in ('planerad', 'loggad')),
  disciplin text,
  backe text,
  antal_ak integer check (antal_ak is null or antal_ak between 0 and 200),
  kansla integer check (kansla is null or kansla between 1 and 5),
  fokus text,
  anteckning text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists alpin_dagar_owner_datum on public.alpin_dagar (owner_id, datum desc);

alter table public.alpin_dagar enable row level security;

drop policy if exists "alpin_dagar egna" on public.alpin_dagar;
create policy "alpin_dagar egna" on public.alpin_dagar
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

grant select, insert, update, delete on public.alpin_dagar to authenticated;

notify pgrst, 'reload schema';
