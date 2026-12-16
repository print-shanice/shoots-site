# shoots

a photography portfolio, organised by trip. photos are read from a local folder in development and from supabase storage in production.

visitors see public trips. any trip can also have share links, each with its own photos and download setting.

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

when signed in, a trip page shows every photo, and switches to what everyone or a share link sees: pick photos for it (shift-click for a range) or preview it. photos can be reordered, given a place and set as the cover. in the photo view: `h` public on/off, `c` set cover, `p` edit place.

trips can also be made on the site (`+ new trip`), and photos added to any trip (`add photos`, or drop jpegs onto it). new photos are hidden until picked for everyone. `select` deletes photos, and `delete trip` sits at the bottom of a trip. `order` on the front page lists the trips to drag into place (or move with the arrow keys); a trip not yet placed goes first. deleting is permanent: `npm run sync` skips deleted photos and trips, and never touches the photo folders. locally, uploads are kept in `.data/uploads/`.

each trip can have a song (mp3 or m4a, up to 20 mb) that plays with its slideshow: `add a song` next to play, then drag the line to choose where it starts. the owner and share links hear it; public visitors don't. `m` mutes it during the slideshow.

## deployment

1. create a supabase project and run `supabase/schema.sql` in the sql editor (it is safe to run again after an update)
2. set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`, then run `npm run sync` to upload the photos (`npm run sync -- "trip name"` for one trip, `-- --dry` to preview)
3. on vercel, set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `OWNER_PASSWORD` (12+ characters), `SESSION_SECRET` (32+ characters) and `CRON_SECRET`

a daily cron (`vercel.json`) pings supabase so the free-tier project doesn't pause.
