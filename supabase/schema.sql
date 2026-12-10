-- Run once in the Supabase SQL editor.
-- RLS is enabled with no policies, so the anon key can read nothing. The server uses the
-- service role key and does its own access checks.

create table if not exists trips (
  slug        text primary key,
  name        text not null,
  year        int  not null default 0,
  places      text not null default '',
  visibility  text not null default 'private' check (visibility in ('public', 'private')),
  downloads   boolean not null default false,  -- for the public trip
  created_at  timestamptz not null default now()
);

create table if not exists photos (
  trip      text not null references trips(slug) on delete cascade,
  id        text not null,
  width     int  not null,
  height    int  not null,
  place     text not null default '',
  hidden    boolean not null default false,  -- left out of the public trip
  position  int  not null default 0,
  version   text not null,               -- changes when the photo changes; part of its storage path
  blur      text not null default '',    -- a 24 px webp shown while the photo loads
  primary key (trip, id)
);

-- share links: each has its own photos and download setting
create table if not exists links (
  id         text primary key,
  trip       text not null references trips(slug) on delete cascade,
  token      text not null unique,
  name       text not null default '',
  downloads  boolean not null default false,
  position   int  not null default 0
);

create table if not exists link_photos (
  link   text not null references links(id) on delete cascade,
  trip   text not null,
  photo  text not null,
  primary key (link, photo),
  foreign key (trip, photo) references photos(trip, id) on delete cascade
);

alter table trips enable row level security;
alter table photos enable row level security;
alter table links enable row level security;
alter table link_photos enable row level security;

-- private bucket, read server-side with the service role key
insert into storage.buckets (id, name, public)
values ('photos', 'photos', false)
on conflict (id) do nothing;
