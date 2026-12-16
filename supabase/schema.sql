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

-- trips created on the site rather than synced from a photo folder
alter table trips add column if not exists made boolean not null default false;

-- front page order; null (a new trip) goes first
alter table trips add column if not exists position int;

-- the song played with the trip's slideshow: name, type, version, bytes, seconds, start
alter table trips add column if not exists song jsonb;

-- share tokens moved to links; databases set up before that still require one here
do $$ begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'trips' and column_name = 'token') then
    alter table public.trips alter column token drop not null;
  end if;
end $$;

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

-- share links: each has its own photos, download setting, password and end
create table if not exists links (
  id          text primary key,
  trip        text not null references trips(slug) on delete cascade,
  token       text not null unique,
  name        text not null default '',
  downloads   boolean not null default false,
  position    int  not null default 0,
  password    text not null default '',  -- shown to the owner, asked of visitors; empty opens nothing
  expires_at  timestamptz not null default now() + interval '7 days'
);

-- links made before passwords: give each a password and a week
alter table links add column if not exists password text not null default '';
alter table links add column if not exists expires_at timestamptz not null default now() + interval '7 days';
update links set password = substr(md5(random()::text || id), 1, 12) where password = '';

create table if not exists link_photos (
  link   text not null references links(id) on delete cascade,
  trip   text not null,
  photo  text not null,
  primary key (link, photo),
  foreign key (trip, photo) references photos(trip, id) on delete cascade
);

-- photos and trips deleted on the site; npm run sync skips them. photo = '' is the whole trip
create table if not exists deleted (
  trip   text not null,
  photo  text not null default '',
  primary key (trip, photo)
);

alter table trips enable row level security;
alter table photos enable row level security;
alter table links enable row level security;
alter table link_photos enable row level security;
alter table deleted enable row level security;

-- private bucket, read server-side with the service role key
insert into storage.buckets (id, name, public)
values ('photos', 'photos', false)
on conflict (id) do nothing;
