# shoots

a photography portfolio, organised by trip. photos are read from a local folder in development and from supabase storage in production.

visitors see public trips. link-only trips are shared through a private link, and private trips are only visible when signed in.

## stack

next.js 16 (app router), react 19, sharp, supabase (postgres + storage), vercel.

## development

```
npm install
npm run dev        # http://localhost:3000
npm run preview    # production build, served locally
```

copy `.env.example` to `.env.local` and set `SHOOTS_DIR` to the folder of trips. each trip is a subfolder (not starting with `_`) with jpegs at its top level. resized copies are cached in `.cache/`, and site settings (visibility, order, places, hidden photos, share links) are stored in `.data/site.json`.

the local password is `shoots`.

## testing

```
npm test               # unit tests (vitest)
npm run test:coverage  # with a coverage report in coverage/
npm run test:e2e       # production build + browser tests (playwright)
```

unit tests sit next to the code they cover (`*.test.ts`). browser tests are in `e2e/` and run against generated photos in `.e2e/`, so real trips and settings are never touched. run `npx playwright install chromium` once before the first browser run. ci runs both on every push and pull request.

## admin

when signed in, each trip can be public, link-only or private, and photos can be reordered, hidden, given a place and set as the cover. several photos can be selected at once (shift-click / ⌘-click). in the photo view: `h` hide, `c` set cover, `p` edit place.

## deployment

1. create a supabase project and run `supabase/schema.sql` in the sql editor
2. set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`, then run `npm run sync` to upload the photos (`npm run sync -- "trip name"` for one trip, `-- --dry` to preview)
3. on vercel, set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `OWNER_PASSWORD` (12+ characters), `SESSION_SECRET` (32+ characters) and `CRON_SECRET`

a daily cron (`vercel.json`) pings supabase so the free-tier project doesn't pause.
