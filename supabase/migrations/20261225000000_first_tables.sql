-- The tables of phase 1. Every row belongs to one person, and only that person can reach it.
-- Nothing is ever deleted from the app: a removed row gets a `deleted_at` or an `end_day`.

-- ---------------------------------------------------------------------------
-- Helpers. They live in a schema that the website cannot reach.
-- ---------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- The server decides when a row was last changed. The app asks for "everything newer than ..."
create function private.touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Every table of a person gets the same protection with one line.
create function private.own_rows_only(target regclass) returns void
language plpgsql set search_path = '' as $$
begin
  execute format('alter table %s enable row level security', target);
  execute format('revoke all on table %s from public, anon, authenticated', target);
  execute format('grant select, insert, update on table %s to authenticated', target);
  execute format(
    'create policy "read own rows" on %s for select to authenticated using ((select auth.uid()) = user_id)', target);
  execute format(
    'create policy "add own rows" on %s for insert to authenticated with check ((select auth.uid()) = user_id)', target);
  execute format(
    'create policy "change own rows" on %s for update to authenticated '
    'using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', target);
  execute format(
    'create trigger touch before insert or update on %s for each row execute function private.touch()', target);
end;
$$;

-- One account only. The first person to sign in owns the planner, and everyone after that is refused.
create function private.only_one_account() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(20261225);
  if exists (select 1 from auth.users) then
    raise exception 'This planner already has its owner.';
  end if;
  return new;
end;
$$;

create trigger only_one_account before insert on auth.users
  for each row execute function private.only_one_account();

revoke execute on all functions in schema private from public, anon, authenticated;

-- Supabase's own helper for new tables does not have to be callable from outside.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- The person
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique default auth.uid() references auth.users (id) on delete cascade,
  name text not null default '' check (char_length(name) <= 80),
  timezone text not null default 'UTC' check (char_length(timezone) <= 64),
  day_start smallint not null default 240 check (day_start between 0 and 720),
  evening_at smallint not null default 1260 check (evening_at between 0 and 1439),
  week_start smallint not null default 1 check (week_start between 1 and 7),
  color text not null default 'phthalo'
    check (color in ('phthalo', 'midnight', 'violet', 'red', 'orange', 'gold', 'graphite')),
  sound boolean not null default true,
  less_motion boolean not null default false,
  clock_24h boolean not null default true,
  ai_on boolean not null default false,
  ai_may_read_notes boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.areas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key text not null check (char_length(key) between 1 and 40),
  name text not null check (char_length(name) between 1 and 40),
  icon text not null check (char_length(icon) <= 40),
  sort double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, key)
);

-- ---------------------------------------------------------------------------
-- What can be counted, how much is the goal, and every single count
-- ---------------------------------------------------------------------------
create table public.metrics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key text not null check (char_length(key) between 1 and 80),
  name text not null check (char_length(name) between 1 and 120),
  unit text not null default '' check (char_length(unit) <= 20),
  -- sum: glasses of water. last: hours of sleep. check: yes or no.
  adds text not null check (adds in ('sum', 'last', 'check')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, key)
);

-- Goals keep their history: a new goal starts on a day and never changes the past.
create table public.metric_targets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  metric_id uuid not null references public.metrics (id) on delete cascade,
  from_day date not null,
  value numeric not null check (value >= 0),
  value_to numeric check (value_to >= value),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, metric_id, from_day)
);
create index metric_targets_metric on public.metric_targets (metric_id);

create table public.logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  metric_id uuid not null references public.metrics (id) on delete cascade,
  day date not null,
  at timestamptz not null,
  value numeric not null check (value between -1000000 and 1000000),
  meta jsonb not null default '{}'::jsonb check (jsonb_typeof(meta) = 'object'),
  source text not null check (source in ('tap', 'text', 'check_in', 'timer', 'item', 'ai')),
  source_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index logs_metric_day on public.logs (metric_id, day);
create index logs_changes on public.logs (user_id, updated_at);

-- ---------------------------------------------------------------------------
-- Things to do
-- ---------------------------------------------------------------------------
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  icon text not null default '' check (char_length(icon) <= 40),
  area_id uuid references public.areas (id) on delete set null,
  status text not null default 'active' check (status in ('active', 'paused', 'done')),
  sort double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index projects_area on public.projects (area_id);

create table public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  icon text not null default '' check (char_length(icon) <= 40),
  area_id uuid references public.areas (id) on delete set null,
  metric_id uuid not null references public.metrics (id) on delete cascade,
  kind text not null check (kind in ('build', 'quit')),
  -- The card it is shown on. Empty: the habits card, or the quitting card.
  card text check (card in ('sleep', 'food', 'move', 'supplements', 'people', 'calm')),
  -- On which weekdays it is due (1 is Monday). Empty: every day.
  weekdays smallint[] check (weekdays <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[] and cardinality(weekdays) > 0),
  -- Or: this many times a week, on any day.
  times_per_week smallint check (times_per_week between 1 and 7),
  -- With a time, it is also a line in the day list.
  at_min smallint check (at_min between 0 and 1439),
  -- How much counts as done. Empty: the goal of the metric, or simply "yes".
  amount numeric check (amount > 0),
  dose text check (char_length(dose) <= 60),
  look jsonb not null default '{}'::jsonb check (jsonb_typeof(look) = 'object'),
  start_day date not null,
  -- The first day it no longer counts. The days before keep it.
  end_day date,
  sort double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index habits_metric on public.habits (metric_id);
create index habits_area on public.habits (area_id);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 300),
  note text not null default '' check (char_length(note) <= 20000),
  area_id uuid references public.areas (id) on delete set null,
  project_id uuid references public.projects (id) on delete set null,
  habit_id uuid references public.habits (id) on delete set null,
  -- Ticking it also logs this much of this metric: Gym, 60 min.
  metric_id uuid references public.metrics (id) on delete set null,
  amount numeric check (amount > 0),
  parent_id uuid references public.items (id) on delete cascade,
  day date,
  start_min smallint check (start_min between 0 and 1439),
  length_min smallint check (length_min between 1 and 1440),
  timing text not null default 'anytime' check (timing in ('fixed', 'flexible', 'anytime')),
  window_from smallint check (window_from between 0 and 1439),
  window_to smallint check (window_to between 0 and 1439),
  due_day date,
  snoozed_until date,
  repeat jsonb check (jsonb_typeof(repeat) = 'object'),
  sort double precision not null default 0,
  status text not null default 'open' check (status in ('open', 'done', 'dropped')),
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index items_day on public.items (user_id, day);
create index items_changes on public.items (user_id, updated_at);
create index items_area on public.items (area_id);
create index items_project on public.items (project_id);
create index items_habit on public.items (habit_id);
create index items_metric on public.items (metric_id);
create index items_parent on public.items (parent_id);

-- One row for each day on which a repeating item differs from its rule.
create table public.item_days (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  item_id uuid not null references public.items (id) on delete cascade,
  day date not null,
  status text not null default 'open' check (status in ('open', 'done', 'skipped')),
  moved_to date,
  start_min smallint check (start_min between 0 and 1439),
  length_min smallint check (length_min between 1 and 1440),
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, item_id, day)
);
create index item_days_item on public.item_days (item_id);

-- ---------------------------------------------------------------------------
-- The day as a whole, and how Today is laid out
-- ---------------------------------------------------------------------------
create table public.days (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null,
  top3 uuid[] not null default '{}' check (cardinality(top3) <= 3),
  good_thing text not null default '' check (char_length(good_thing) <= 2000),
  journal text not null default '' check (char_length(journal) <= 50000),
  morning_at timestamptz,
  morning_skipped boolean not null default false,
  evening_at timestamptz,
  evening_skipped boolean not null default false,
  -- Written when the day is sealed. `facts` are the numbers of that day, for the year view and the patterns.
  score smallint check (score between 0 and 100),
  facts jsonb check (jsonb_typeof(facts) = 'object'),
  sealed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, day)
);

create table public.cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key text not null check (char_length(key) between 1 and 40),
  visible boolean not null default true,
  sort double precision not null default 0,
  size text not null default 'small' check (size in ('small', 'wide')),
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, key)
);

-- What went wrong on the laptop, so that it can be found and fixed later.
create table public.client_errors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  at timestamptz not null default now(),
  message text not null check (char_length(message) <= 2000),
  stack text not null default '' check (char_length(stack) <= 8000),
  place text not null default '' check (char_length(place) <= 300),
  version text not null default '' check (char_length(version) <= 60),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index client_errors_user on public.client_errors (user_id, at);

-- ---------------------------------------------------------------------------
-- Lock everything
-- ---------------------------------------------------------------------------
select private.own_rows_only(t::regclass)
from unnest(array[
  'public.profiles', 'public.areas', 'public.metrics', 'public.metric_targets', 'public.logs', 'public.projects',
  'public.habits', 'public.items', 'public.item_days', 'public.days', 'public.cards', 'public.client_errors'
]) as t;
