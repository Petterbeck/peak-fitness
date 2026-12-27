-- ============================================================
-- Peak Fitness — KOMPLETT databas-migration
-- ============================================================
-- Kör HELA denna fil i Supabase SQL Editor när som helst.
-- Allt är idempotent (if not exists / or replace) → säkert att köra om.
-- Använd denna om du är osäker på om någon kolumn/tabell saknas.
--
-- Projekt: xywrlqqvdptafunsqebi ("Peak Fitness")
-- Senast uppdaterad: 2026-05-22
-- ============================================================

-- ------------------------------------------------------------
-- 1. PROFILES
-- ------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  name text,
  age int,
  weight_kg numeric,
  height_cm numeric,
  level text default 'beginner',
  theme text default 'light',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
-- Tillägg: födelsedatum (ålder beräknas i appen)
alter table public.profiles add column if not exists birth_date date;

-- ------------------------------------------------------------
-- 2. EXERCISES (övningsbanken)
-- ------------------------------------------------------------
create table if not exists public.exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  muscle text,
  form_tags jsonb default '[]'::jsonb,
  custom_tags jsonb default '[]'::jsonb,
  default_sets int default 3,
  default_reps int default 10,
  media_url text,
  fav boolean default false,
  note text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists exercises_user_id_idx on public.exercises(user_id);
-- Tillägg: tutorial-video-länk (YouTube/Vimeo)
alter table public.exercises add column if not exists video_url text;
-- Tillägg: kondition/cardio-defaults (distans km + tid min som DECIMAL, pulszon som heltal)
alter table public.exercises add column if not exists default_distance numeric;
alter table public.exercises add column if not exists default_time numeric;
alter table public.exercises add column if not exists pulse_zone int;
-- Tillägg: klassificering som persistar (annars re-deriveras/tappas vid sync)
alter table public.exercises add column if not exists primary_form text;
alter table public.exercises add column if not exists use_bodyweight boolean default false;
alter table public.exercises add column if not exists sub_tags jsonb default '[]'::jsonb;

-- ------------------------------------------------------------
-- 3. TRAINING FORMS
-- ------------------------------------------------------------
create table if not exists public.training_forms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  icon text,
  cat text,
  created_at timestamptz default now()
);
create index if not exists training_forms_user_id_idx on public.training_forms(user_id);

-- ------------------------------------------------------------
-- 4. PASS TYPES (träningspass)
-- ------------------------------------------------------------
create table if not exists public.pass_types (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  training_form_id uuid references public.training_forms(id) on delete cascade,
  name text not null,
  description text,
  color text default '#5b52f0',
  form_tags jsonb default '[]'::jsonb,
  exercise_refs jsonb default '[]'::jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists pass_types_user_id_idx on public.pass_types(user_id);
create index if not exists pass_types_form_idx on public.pass_types(training_form_id);
-- Tillägg: egna taggar på pass (utrustning/plats: utegym, hantlar...)
alter table public.pass_types add column if not exists custom_tags jsonb default '[]'::jsonb;

-- ------------------------------------------------------------
-- 5. PLANNED WORKOUTS (kalender + schema)
-- ------------------------------------------------------------
create table if not exists public.planned_workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  pass_id uuid references public.pass_types(id) on delete set null,
  date date not null,
  notes text,
  created_at timestamptz default now()
);
create index if not exists planned_workouts_user_date_idx on public.planned_workouts(user_id, date);

-- ------------------------------------------------------------
-- 6. WORKOUT HISTORY (loggade pass)
-- ------------------------------------------------------------
create table if not exists public.workout_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  pass_id uuid references public.pass_types(id) on delete set null,
  pass_name text,
  form_name text,
  form_cat text,
  performed_at timestamptz not null default now(),
  duration_seconds int,
  feel int check (feel between 1 and 5),
  note text,
  exercises jsonb,
  created_at timestamptz default now()
);
create index if not exists workout_history_user_date_idx on public.workout_history(user_id, performed_at desc);

-- ------------------------------------------------------------
-- 7. USER GOALS
-- ------------------------------------------------------------
create table if not exists public.user_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  current_value text,
  target_value text,
  progress int default 0,
  color text default '#e8440a',
  target_weeks int,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists user_goals_user_id_idx on public.user_goals(user_id);
-- Tillägg v2: auto-tracking av mål
alter table public.user_goals add column if not exists tracking_mode text default 'manual';
alter table public.user_goals add column if not exists exercise_name text;
alter table public.user_goals add column if not exists metric text;
alter table public.user_goals add column if not exists start_value numeric;
alter table public.user_goals add column if not exists target_value_num numeric;
alter table public.user_goals add column if not exists start_date date;

-- ------------------------------------------------------------
-- 8. SHARES (delningsfunktion)
-- ------------------------------------------------------------
create table if not exists public.shares (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  type text not null,            -- 'pass' | 'program' | 'exercise'
  title text,
  payload jsonb not null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists shares_code_idx on public.shares(code);
create index if not exists shares_owner_idx on public.shares(owner_id);

-- ============================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================
alter table public.profiles enable row level security;
alter table public.exercises enable row level security;
alter table public.training_forms enable row level security;
alter table public.pass_types enable row level security;
alter table public.planned_workouts enable row level security;
alter table public.workout_history enable row level security;
alter table public.user_goals enable row level security;
alter table public.shares enable row level security;

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "own exercises" on public.exercises;
create policy "own exercises" on public.exercises
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own training forms" on public.training_forms;
create policy "own training forms" on public.training_forms
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own pass types" on public.pass_types;
create policy "own pass types" on public.pass_types
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own planned workouts" on public.planned_workouts;
create policy "own planned workouts" on public.planned_workouts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own workout history" on public.workout_history;
create policy "own workout history" on public.workout_history
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own goals" on public.user_goals;
create policy "own goals" on public.user_goals
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Shares: ägaren kan göra allt med sina egna delningar
drop policy if exists "own shares" on public.shares;
create policy "own shares" on public.shares
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

-- ============================================================
-- RPC: läs en delning via kod (säker — exponerar inte hela tabellen)
-- ============================================================
create or replace function public.get_share(share_code text)
returns table(id uuid, code text, type text, title text, payload jsonb, owner_id uuid, updated_at timestamptz)
language sql security definer stable
as $$
  select id, code, type, title, payload, owner_id, updated_at
  from public.shares
  where code = upper(share_code)
  limit 1;
$$;
grant execute on function public.get_share(text) to anon, authenticated;

-- ============================================================
-- TRIGGER: skapa profil automatiskt vid registrering
-- ============================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ------------------------------------------------------------
-- 11. ROUTINES + ROUTINE_LOGS (rutin-tracking i Min logg)
-- ------------------------------------------------------------
-- Egna rutiner (1-5 st) — de 5 fasta (Sömn/Kost/Träning/Skärmtid/Studier) lever som
-- konstanter i appen och syncas INTE som rader här. Bara dina egna routine_logs har
-- en system-key (sleep/food/training/screen/studies) eller en custom routine_id.
create table if not exists public.routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null,
  icon text,
  sort_order int default 0,
  archived boolean default false,
  created_at timestamptz default now()
);
-- Tillägg: valfri beskrivning som visas i info-popup
alter table public.routines add column if not exists description text;
create index if not exists routines_user_id_idx on public.routines(user_id);
alter table public.routines enable row level security;
drop policy if exists routines_own on public.routines;
create policy routines_own on public.routines for all using (user_id = auth.uid());

-- Daglig score 1-4 per rutin. routine_key = 'sleep'|'food'|'training'|'screen'|'studies'
-- för system-rutiner, eller UUID-string för en egen rutin.
create table if not exists public.routine_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  routine_key text not null,
  score int not null check (score between 1 and 4),
  notes text,
  updated_at timestamptz default now(),
  unique (user_id, date, routine_key)
);
create index if not exists routine_logs_user_date_idx on public.routine_logs(user_id, date);
alter table public.routine_logs enable row level security;
drop policy if exists routine_logs_own on public.routine_logs;
create policy routine_logs_own on public.routine_logs for all using (user_id = auth.uid());

-- ------------------------------------------------------------
-- 12. PLANNED_WORKOUTS sortering (ordning på samma dag)
-- ------------------------------------------------------------
alter table public.planned_workouts add column if not exists sort_order int default 0;

-- ------------------------------------------------------------
-- 16. DATA_SNAPSHOTS (rullande 7-dagars full-state-backups)
-- ------------------------------------------------------------
-- En rad per (user_id, snapshot_date) med hela användarens data-tillstånd
-- som JSON. Skapas 1x/dag vid app-start om senaste > 24h gammal.
create table if not exists public.data_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  snapshot_date date not null,
  payload jsonb not null,
  meta jsonb, -- {passCount, exCount, plannedCount, historyCount} för snabb-preview
  created_at timestamptz default now(),
  unique(user_id, snapshot_date)
);
create index if not exists data_snapshots_user_idx on public.data_snapshots(user_id, snapshot_date desc);
alter table public.data_snapshots enable row level security;
drop policy if exists data_snapshots_own on public.data_snapshots;
create policy data_snapshots_own on public.data_snapshots for all using (user_id = auth.uid());

-- ------------------------------------------------------------
-- 15. SLEEP + NUTRITION-LOGGAR (sömn i timmar, utökad kostlogg)
-- ------------------------------------------------------------
-- Sömn-mål + kostlogg-läge bor på profilen
alter table public.profiles add column if not exists target_sleep_hours numeric default 8;
alter table public.profiles add column if not exists nutrition_log_mode text default 'simple'; -- 'simple' eller 'advanced'

-- En rad per dag per användare: antal timmar sömn
create table if not exists public.sleep_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  hours numeric not null check (hours >= 0 and hours <= 24),
  updated_at timestamptz default now(),
  unique(user_id, date)
);
create index if not exists sleep_logs_user_date_idx on public.sleep_logs(user_id, date);
alter table public.sleep_logs enable row level security;
drop policy if exists sleep_logs_own on public.sleep_logs;
create policy sleep_logs_own on public.sleep_logs for all using (user_id = auth.uid());

-- En rad per dag per användare: kostlogg (avancerad). Vid enkelt läge använder vi
-- routine_logs som vanligt (routine_key='food', score 1-4).
create table if not exists public.nutrition_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  meal_breakfast boolean default false,
  meal_snack_morning boolean default false,
  meal_lunch boolean default false,
  meal_snack_afternoon boolean default false,
  meal_dinner boolean default false,
  meal_supper boolean default false,
  quality_score int check (quality_score between 1 and 4),
  updated_at timestamptz default now(),
  unique(user_id, date)
);
create index if not exists nutrition_logs_user_date_idx on public.nutrition_logs(user_id, date);
alter table public.nutrition_logs enable row level security;
drop policy if exists nutrition_logs_own on public.nutrition_logs;
create policy nutrition_logs_own on public.nutrition_logs for all using (user_id = auth.uid());

-- ------------------------------------------------------------
-- 14. STRAVA TOKENS (OAuth-tokens per användare, en rad per användare)
-- ------------------------------------------------------------
create table if not exists public.strava_tokens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  access_token text not null,
  refresh_token text not null,
  expires_at bigint not null,
  athlete_id bigint,
  athlete_firstname text,
  athlete_lastname text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
alter table public.strava_tokens enable row level security;
-- Användaren kan SE sin egen rad (för att kolla anslutningsstatus + atletnamn).
-- Inga write-policies → bara service_role i Vercel-funktioner får skriva.
drop policy if exists strava_tokens_own_select on public.strava_tokens;
create policy strava_tokens_own_select on public.strava_tokens for select using (user_id = auth.uid());

-- ------------------------------------------------------------
-- 13. WORKOUT_HISTORY — Garmin-import: utökade fält per pass
-- ------------------------------------------------------------
-- source: 'manual' (default) eller 'garmin-tcx'/'garmin-gpx'/'strava'
-- distance_km, elevation_gain (m), avg_hr (bpm), avg_pace_sec_per_km — pass-totaler
-- laps jsonb: [{idx, distance_m, duration_sec, elevation_gain, avg_hr, avg_pace_sec_per_km}]
alter table public.workout_history add column if not exists source text;
alter table public.workout_history add column if not exists distance_km numeric;
alter table public.workout_history add column if not exists elevation_gain numeric;
alter table public.workout_history add column if not exists avg_hr int;
alter table public.workout_history add column if not exists avg_pace_sec_per_km numeric;
alter table public.workout_history add column if not exists laps jsonb;

-- ------------------------------------------------------------
-- 15. ALPIN AI-COACH: analyser och rättelser (se docs/alpin/supabase-alpin.sql)
-- ------------------------------------------------------------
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

-- =========================================
-- 16. ALPIN SKIDDAGAR
-- =========================================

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

-- ============================================================
-- Ladda om PostgREST schema-cache (så nya kolumner syns direkt)
-- ============================================================
notify pgrst, 'reload schema';

-- ============================================================
-- KLART! Hela schemat är på plats.
-- ============================================================
