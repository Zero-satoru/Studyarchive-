-- Run this once in Supabase SQL Editor for the Studyarchive project.
create table if not exists public.archive_notes (
  id uuid primary key,
  object_key text not null,
  section text not null check (section in ('Notes','Assignments','Others')),
  title text not null,
  chapter text not null,
  description text default '',
  subject text not null,
  class text not null,
  language text default 'English',
  ext text not null,
  created_at timestamptz not null default now(),
  downloads bigint not null default 0
);
create table if not exists public.archive_threads (
  id uuid primary key,
  reader text not null,
  name text not null,
  subject text not null,
  kind text not null check (kind in ('Request','Message')),
  updated timestamptz not null default now(),
  admin_unread boolean not null default true,
  user_unread boolean not null default false,
  messages jsonb not null default '[]'::jsonb
);
create table if not exists public.archive_sessions (
  token_hash text primary key,
  reader text not null,
  is_admin boolean not null default false,
  expires_at timestamptz not null
);
alter table public.archive_notes enable row level security;
alter table public.archive_threads enable row level security;
alter table public.archive_sessions enable row level security;
revoke all on public.archive_notes, public.archive_threads, public.archive_sessions from anon, authenticated;
grant all on public.archive_notes, public.archive_threads, public.archive_sessions to service_role;
