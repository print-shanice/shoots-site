// npm run sync [-- "europe 2026"] [-- --dry]
// Uploads each trip's top-level JPEGs to Supabase: WebP at 640/1280/2048/3000 px, a 1200 px JPEG
// preview and a 3000 px JPEG download, metadata stripped. Already uploaded photos are skipped unless the
// file changed, local settings are copied on a trip's first upload, and nothing is deleted. Photos and
// trips deleted on the site are skipped.
import { promises as fs } from 'fs'
import path from 'path'
import sharp from 'sharp'
import { createClient } from '@supabase/supabase-js'

const cwd = process.cwd()
// minimal .env.local reader
try {
  for (const line of (await fs.readFile(path.join(cwd, '.env.local'), 'utf8')).split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '')
  }
} catch {}

const args = process.argv.slice(2)
const dry = args.includes('--dry')
const only = args.filter((a) => !a.startsWith('--'))
const ROOT = process.env.SHOOTS_DIR || path.resolve(cwd, '..')
const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env
if (!dry && (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY)) {
  console.error('add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to .env.local first (see README)')
  process.exit(1)
}
const sb = dry ? null : createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

const JPEG = /\.jpe?g$/i
const slugify = (s) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'x'
const byName = (a, b) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' })
const yearOf = (n) => Math.max(0, ...(n.match(/\b(19|20)\d\d\b/g) ?? []).map(Number))

const local = await fs.readFile(path.join(cwd, '.data', 'site.json'), 'utf8').then(JSON.parse).catch(() => ({ trips: {} }))

// keep in sync with VARIANTS in lib/images.ts
const VARIANTS = {
  '640': { edge: 640, type: 'webp', quality: 78 },
  '1280': { edge: 1280, type: 'webp', quality: 80 },
  '2048': { edge: 2048, type: 'webp', quality: 82 },
  '3000': { edge: 3000, type: 'webp', quality: 84 },
  og: { edge: 1200, type: 'jpeg', quality: 82 },
  dl: { edge: 3000, type: 'jpeg', quality: 90 },
}

async function renderAll(file, want = Object.keys(VARIANTS)) {
  const base = await sharp(file, { failOn: 'none' })
    .rotate()
    .resize({ width: 3000, height: 3000, fit: 'inside', withoutEnlargement: true, kernel: 'lanczos3' })
    .raw()
    .toBuffer({ resolveWithObject: true })
  const raw = { raw: { width: base.info.width, height: base.info.height, channels: base.info.channels } }
  const out = {}
  for (const size of want) {
    const v = VARIANTS[size]
    let img = sharp(base.data, raw)
    if (v.edge < 3000) img = img.resize({ width: v.edge, height: v.edge, fit: 'inside', withoutEnlargement: true, kernel: 'lanczos3' })
    img = img.sharpen({ sigma: v.edge <= 1280 ? 0.5 : 0.35 })
    out[size] = await (v.type === 'webp'
      ? img.webp({ quality: v.quality, effort: 4, smartSubsample: true })
      : img.jpeg({ quality: v.quality, mozjpeg: true, chromaSubsampling: v.quality >= 90 ? '4:4:4' : '4:2:0' })
    ).toBuffer()
  }
  return out
}

async function probe(file) {
  const m = await sharp(file, { failOn: 'none' }).metadata()
  const w = m.width ?? 3, h = m.height ?? 2
  const dims = (m.orientation ?? 1) >= 5 ? { width: h, height: w } : { width: w, height: h }
  const tiny = await sharp(file, { failOn: 'none' }).rotate().resize(24, 24, { fit: 'inside' }).webp({ quality: 50 }).toBuffer()
  return { ...dims, blur: `data:image/webp;base64,${tiny.toString('base64')}` }
}

async function must(p) {
  const { data, error } = await p
  if (error) throw error
  return data
}

const dirs = (await fs.readdir(ROOT, { withFileTypes: true }))
  .filter((d) => d.isDirectory() && !d.name.startsWith('_') && !d.name.startsWith('.'))
  .filter((d) => !only.length || only.includes(d.name))

// deleted on the site: photo '' is the whole trip
const gone = new Map()
if (!dry) {
  for (const r of await must(sb.from('deleted').select('trip, photo'))) {
    if (!gone.has(r.trip)) gone.set(r.trip, new Set())
    gone.get(r.trip).add(r.photo)
  }
}

let uploaded = 0
for (const d of dirs) {
  const names = (await fs.readdir(path.join(ROOT, d.name))).filter((n) => JPEG.test(n) && !n.startsWith('.')).sort(byName)
  if (!names.length) continue
  const slug = slugify(d.name)
  const ls = local.trips?.[slug]
  const all = []
  const seen = new Set()
  for (const n of names) {
    let id = slugify(n.replace(JPEG, ''))
    while (seen.has(id)) id += '-2'
    seen.add(id)
    all.push({ id, file: n })
  }
  if (dry) {
    console.log(`${d.name}: ${all.length} photos`)
    continue
  }
  const skip = gone.get(slug) ?? new Set()
  if (skip.has('')) {
    console.log(`${d.name}: deleted on the site, skipped`)
    continue
  }
  const ids = all.filter((p) => !skip.has(p.id))

  const existing = await must(sb.from('trips').select('slug').eq('slug', slug))
  const created = !existing.length
  if (created) {
    await must(sb.from('trips').insert({
      slug, name: ls?.name || d.name, year: yearOf(d.name),
      places: ls?.places ?? '', visibility: ls?.visibility === 'public' ? 'public' : 'private', downloads: ls?.downloads ?? false,
    }))
  }
  const have = new Map((await must(sb.from('photos').select('id, version').eq('trip', slug))).map((r) => [r.id, r.version]))
  const rank = new Map((ls?.order ?? []).map((id, i) => [id, i]))
  let next = have.size
  for (const p of ids) {
    const st = await fs.stat(path.join(ROOT, d.name, p.file))
    p.version = (Math.round(st.mtimeMs) ^ st.size).toString(36).replace('-', 'n')
  }
  // new photos, then ones whose file changed since they were uploaded
  const todo = ids
    .filter((p) => have.get(p.id) !== p.version)
    .sort((a, b) => have.has(a.id) - have.has(b.id) || (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9))
  for (const p of todo) {
    const file = path.join(ROOT, d.name, p.file)
    const { version } = p
    const info = await probe(file)
    const sizes = await renderAll(file)
    for (const [size, data] of Object.entries(sizes)) {
      const ext = VARIANTS[size].type === 'webp' ? 'webp' : 'jpg'
      await must(sb.storage.from('photos').upload(`${slug}/${p.id}/${version}/${size}.${ext}`, data, {
        contentType: VARIANTS[size].type === 'webp' ? 'image/webp' : 'image/jpeg', upsert: true, cacheControl: '31536000',
      }))
    }
    if (have.has(p.id)) {
      // replaced file: new images, same place, visibility and position
      await must(sb.from('photos').update({ width: info.width, height: info.height, version, blur: info.blur }).eq('trip', slug).eq('id', p.id))
    } else {
      const lp = ls?.photos?.[p.id]
      await must(sb.from('photos').insert({
        trip: slug, id: p.id, width: info.width, height: info.height, version, blur: info.blur,
        place: lp?.place ?? '', hidden: !!lp?.hidden, position: rank.has(p.id) ? rank.get(p.id) : 10000 + next++,
      }))
    }
    uploaded++
    process.stdout.write(`\r${d.name}: ${todo.indexOf(p) + 1} of ${todo.length} uploaded`)
  }
  console.log(todo.length ? '' : `${d.name}: up to date`)
  // share links once the photos they point at exist
  if (created) {
    const known = new Set(ids.map((p) => p.id))
    for (const [i, l] of (ls?.links ?? []).entries()) {
      await must(sb.from('links').insert({
        id: l.id, trip: slug, token: l.token, name: l.name, downloads: l.downloads, position: i,
        ...(l.password && { password: l.password }), ...(l.expires && { expires_at: l.expires }),
      }))
      const rows = l.photos.filter((id) => known.has(id)).map((photo) => ({ link: l.id, trip: slug, photo }))
      if (rows.length) await must(sb.from('link_photos').insert(rows))
    }
  }
}
console.log(dry ? 'dry run, nothing uploaded' : `done, ${uploaded} new or changed photos`)
