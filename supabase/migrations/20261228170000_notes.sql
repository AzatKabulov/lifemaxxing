-- Notes, for piece 2.5. It only adds a table, nothing that is there already changes.

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null default '' check (char_length(title) <= 300),
  -- The text with its headings and lists, the way the editor keeps it. It has no limit, so a long note is never refused.
  body jsonb not null default '{}'::jsonb check (jsonb_typeof(body) = 'object'),
  -- The words of `body` alone, for the search and for short previews.
  plain text not null default '' check (char_length(plain) <= 200000),
  pinned boolean not null default false,
  -- The life day it belongs to. Empty: to no day.
  day date,
  -- When its words were last changed. Pinning it or linking it to a day is not writing.
  edited_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index notes_changes on public.notes (user_id, updated_at);

select private.own_rows_only('public.notes');
