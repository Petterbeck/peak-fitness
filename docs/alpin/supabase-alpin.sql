-- ============================================================
-- Peak Fitness Alpin — AI-coach: analyser och rättelser
-- ============================================================
-- Kör hela filen i Supabase SQL Editor. Idempotent: säkert att köra om.
-- Samma innehåll finns som avsnitt 15 i supabase-migrations.sql.
--
-- alpin_analyser  = en AI-analys, ägd av åkaren. Delas via en kod.
-- alpin_rattelser = åkarens eller coachens bedömning och rättelse av en
--                   analys (en rad per analys och person). Rättelserna
--                   skickas med i åkarens kommande analyser så att
--                   AI-coachen tar efter coachens fokus, ord och begrepp.
-- ============================================================

create table if not exists public.alpin_analyser (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  code text unique not null default upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8)),
  created_at timestamptz default now(),
  info jsonb not null default '{}'::jsonb,
  analys jsonb not null,
  bilder jsonb not null default '[]'::jsonb
);
create index if not exists alpin_analyser_owner_idx on public.alpin_analyser(owner_id, created_at desc);
alter table public.alpin_analyser enable row level security;
drop policy if exists alpin_analyser_own on public.alpin_analyser;
create policy alpin_analyser_own on public.alpin_analyser
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create table if not exists public.alpin_rattelser (
  id uuid primary key default gen_random_uuid(),
  analys_id uuid not null references public.alpin_analyser(id) on delete cascade,
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  roll text not null check (roll in ('coach', 'akare')),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique (analys_id, author_id)
);
create index if not exists alpin_rattelser_analys_idx on public.alpin_rattelser(analys_id);
alter table public.alpin_rattelser enable row level security;
-- Läsa: den som skrev rättelsen, och ägaren av analysen.
-- Skriva: bara via funktionen alpin_spara_rattelse (kräver koden).
drop policy if exists alpin_rattelser_read on public.alpin_rattelser;
create policy alpin_rattelser_read on public.alpin_rattelser
  for select using (
    author_id = auth.uid()
    or exists (select 1 from public.alpin_analyser a where a.id = analys_id and a.owner_id = auth.uid())
  );

-- Hämta en delad analys via kod, med rättelserna som läsaren får se.
create or replace function public.alpin_hamta_delad(p_code text)
returns jsonb
language plpgsql security definer stable
set search_path = public
as $$
declare
  a public.alpin_analyser;
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Inte inloggad'; end if;
  select * into a from public.alpin_analyser where code = upper(trim(p_code));
  if not found then return null; end if;
  return jsonb_build_object(
    'id', a.id, 'code', a.code, 'created_at', a.created_at,
    'info', a.info, 'analys', a.analys, 'bilder', a.bilder,
    'ar_agare', a.owner_id = me,
    'rattelser', coalesce((
      select jsonb_agg(jsonb_build_object('roll', r.roll, 'payload', r.payload, 'updated_at', r.updated_at, 'egen', r.author_id = me) order by r.updated_at desc)
      from public.alpin_rattelser r
      where r.analys_id = a.id and (r.author_id = me or a.owner_id = me)
    ), '[]'::jsonb)
  );
end;
$$;
grant execute on function public.alpin_hamta_delad(text) to authenticated;

-- Spara (eller uppdatera) min rättelse av en analys som jag har koden till.
create or replace function public.alpin_spara_rattelse(p_code text, p_roll text, p_payload jsonb)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  aid uuid;
  rid uuid;
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Inte inloggad'; end if;
  if p_roll not in ('coach', 'akare') then raise exception 'Ogiltig roll'; end if;
  if octet_length(p_payload::text) > 20000 then raise exception 'För lång rättelse'; end if;
  select id into aid from public.alpin_analyser where code = upper(trim(p_code));
  if aid is null then raise exception 'Analysen finns inte'; end if;
  insert into public.alpin_rattelser (analys_id, author_id, roll, payload)
  values (aid, me, p_roll, p_payload)
  on conflict (analys_id, author_id)
  do update set roll = excluded.roll, payload = excluded.payload, updated_at = now()
  returning id into rid;
  return rid;
end;
$$;
grant execute on function public.alpin_spara_rattelse(text, text, jsonb) to authenticated;

-- Senaste rättelserna av MINA analyser (används när en ny analys görs).
create or replace function public.alpin_coachkontext()
returns jsonb
language sql security definer stable
set search_path = public
as $$
  select coalesce(jsonb_agg(x order by x->>'updated_at' desc), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'roll', r.roll, 'payload', r.payload, 'updated_at', r.updated_at,
      'disciplin', a.info->>'disciplin', 'analys_datum', a.created_at
    ) as x
    from public.alpin_rattelser r
    join public.alpin_analyser a on a.id = r.analys_id
    where a.owner_id = auth.uid()
    order by r.updated_at desc
    limit 15
  ) s;
$$;
grant execute on function public.alpin_coachkontext() to authenticated;

notify pgrst, 'reload schema';
