-- The focus timer: the lengths the owner can pick, and every round. This only adds, nothing that is there changes.

create table public.focus_presets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- Empty: it is simply called "25/5".
  name text not null default '' check (char_length(name) <= 40),
  work_min smallint not null default 25 check (work_min between 1 and 600),
  -- 0: no break after it.
  break_min smallint not null default 5 check (break_min between 0 and 240),
  sort double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index focus_presets_user on public.focus_presets (user_id);

-- A round knows when it ends, so a reload or a closed laptop doesn't stop it. Its lengths are its own: a preset can
-- change later. How many minutes it was worth is a row in `logs`.
create table public.focus_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- What it was for. Empty: simply focus.
  item_id uuid references public.items (id) on delete set null,
  work_min smallint not null default 25 check (work_min between 1 and 600),
  break_min smallint not null default 5 check (break_min between 0 and 240),
  started_at timestamptz not null,
  -- When the work is over and the break begins. A pause moves it.
  ends_at timestamptz not null,
  -- Since when it waits. Empty: it runs.
  paused_at timestamptz,
  -- When the owner ended it by hand: the work before its time, or the break.
  stopped_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (ends_at > started_at)
);
create index focus_sessions_changes on public.focus_sessions (user_id, updated_at);
create index focus_sessions_item on public.focus_sessions (item_id);

select private.own_rows_only(t::regclass)
from unnest(array['public.focus_presets', 'public.focus_sessions']) as t;
