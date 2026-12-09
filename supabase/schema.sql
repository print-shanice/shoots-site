-- Run once in the Supabase SQL editor.
-- RLS is enabled with no policies, so the anon key can read nothing. The server uses the
-- service role key and does its own access checks.

create table if not exists trips (
  slug        text primary key,
  name        text not null,
  year        int  not null default 0,
  places      text not null default '',
  visibility  text not null default 'private' check (visibility in ('public', 'link', 'private')),
  token       text not null unique,
  downloads   boolean not null default false,
  created_at  timestamptz not null default now()
);

create table if not exists photos (
  trip      text not null references trips(slug) on delete cascade,
  id        text not null,
  width     int  not null,
  height    int  not null,
  place     text not null default '',
  hidden    boolean not null default false,
  position  int  not null default 0,
  version   text not null,               -- changes when the photo changes; part of its storage path
  blur      text not null default '',    -- a 24 px webp shown while the photo loads
  primary key (trip, id)
);

alter table trips enable row level security;
alter table photos enable row level security;

-- private bucket, read server-side with the service role key
insert into storage.buckets (id, name, public)
values ('photos', 'photos', false)
on conflict (id) do nothing;
