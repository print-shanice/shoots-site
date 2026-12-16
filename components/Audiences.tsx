'use client'

import { useRouter } from 'next/navigation'
import { startTransition, useEffect, useMemo, useOptimistic, useRef, useState } from 'react'
import Rows, { type RowsMode } from './Rows'
import { PlayList } from './Slideshow'
import { PendingTiles, hasFiles, useUploads } from './Uploads'
import {
  createLink, deleteLink, deletePhotos, deleteTrip, extendLink, newLinkPassword, renameLink, setDownloads, setHiddenMany, setLinkDownloads, setLinkPhotos,
  setVisibility,
} from '@/app/actions'
import { extendedEnd, linkEnded } from '@/lib/ends'
import type { PhotoProps } from '@/lib/access'
import type { ShareLink, Visibility } from '@/lib/types'

const ME = 'me'
const NONE: ReadonlySet<string> = new Set()
const EVERYONE = 'everyone'
type Mode = 'pick' | 'preview'

interface Model {
  vis: Visibility
  downloads: Record<string, boolean> // everyone and each link id
  sets: Record<string, ReadonlySet<string>>
  links: ShareLink[]
}
type Change =
  | { kind: 'pick'; key: string; ids: string[]; on: boolean }
  | { kind: 'vis'; vis: Visibility }
  | { kind: 'downloads'; key: string; on: boolean }
  | { kind: 'name'; id: string; name: string }
  | { kind: 'delete'; id: string }
  | { kind: 'expires'; id: string; expires: string }

function reduce(m: Model, c: Change): Model {
  switch (c.kind) {
    case 'pick': {
      const s = new Set(m.sets[c.key])
      for (const id of c.ids) if (c.on) s.add(id); else s.delete(id)
      return { ...m, sets: { ...m.sets, [c.key]: s } }
    }
    case 'vis': return { ...m, vis: c.vis }
    case 'downloads': return { ...m, downloads: { ...m.downloads, [c.key]: c.on } }
    case 'name': return { ...m, links: m.links.map((l) => (l.id === c.id ? { ...l, name: c.name } : l)) }
    case 'delete': return { ...m, links: m.links.filter((l) => l.id !== c.id) }
    case 'expires': return { ...m, links: m.links.map((l) => (l.id === c.id ? { ...l, expires: c.expires } : l)) }
  }
}

/** Owner trip page: who sees what. "me" is every photo; "everyone" and each share link can be picked
 *  photo by photo or previewed exactly as that audience sees it. */
export default function Audiences({
  slug, name, title, photos: given, visibility, downloads, links,
}: {
  slug: string; name: string; title: React.ReactNode; photos: PhotoProps[]; visibility: Visibility; downloads: boolean; links: ShareLink[]
}) {
  // deleted here, before the page catches up
  const [gone, setGone] = useState<ReadonlySet<string>>(NONE)
  const photos = useMemo(() => (gone.size ? given.filter((p) => !gone.has(p.id)) : given), [given, gone])
  const base = useMemo<Model>(() => ({
    vis: visibility,
    downloads: { [EVERYONE]: downloads, ...Object.fromEntries(links.map((l) => [l.id, l.downloads])) },
    sets: { [EVERYONE]: new Set(photos.filter((p) => !p.hidden).map((p) => p.id)), ...Object.fromEntries(links.map((l) => [l.id, new Set(l.photos)])) },
    links,
  }), [photos, visibility, downloads, links])
  const [m, apply] = useOptimistic(base, reduce)
  const [lens, setLens] = useState(ME)
  const [mode, setMode] = useState<Mode>('preview')
  const [swapped, setSwapped] = useState(false)
  const [settings, setSettings] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [copied, setCopied] = useState<'link' | 'password' | null>(null)
  const [confirm, setConfirm] = useState<'password' | 'delete' | null>(null)
  const [focusName, setFocusName] = useState(false)
  const anchor = useRef<number | null>(null)
  const inlineName = useRef<HTMLInputElement>(null)
  const sheetName = useRef<HTMLInputElement>(null)
  const memory = `shoots:audience:${slug}`
  const ids = useMemo(() => photos.map((p) => p.id), [photos])
  const up = useUploads(slug, ids)
  const fileInput = useRef<HTMLInputElement>(null)
  const [dropping, setDropping] = useState(false)
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<ReadonlySet<string>>(NONE)
  const [ask, setAsk] = useState<'photos' | 'trip' | null>(null)
  const router = useRouter()

  const link = m.links.find((l) => l.id === lens)
  const current = lens === EVERYONE || link ? lens : ME
  const chosen = m.sets[current] ?? NONE

  // come back to the same view after opening a photo
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(memory) ?? 'null')
      if (saved?.lens) { setLens(saved.lens); setMode(saved.mode === 'pick' ? 'pick' : 'preview') }
    } catch {}
  }, [memory])
  useEffect(() => {
    try { sessionStorage.setItem(memory, JSON.stringify({ lens: current, mode })) } catch {}
  }, [memory, current, mode])

  useEffect(() => {
    if (!confirm) return
    const t = setTimeout(() => setConfirm(null), 4000)
    return () => clearTimeout(t)
  }, [confirm])

  useEffect(() => {
    if (!sheet) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setSheet(false) } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [sheet])

  // a new link: name it first
  useEffect(() => {
    if (!focusName || !link) return
    setFocusName(false)
    const el = window.matchMedia('(max-width: 700px)').matches ? sheetName.current : inlineName.current
    el?.focus()
    el?.select()
  }, [focusName, link])

  const go = (next: string, nextMode: Mode = 'preview') => {
    if (next === current && nextMode === mode) return
    if (next !== current) setSettings(false)
    setLens(next)
    setMode(nextMode)
    setSwapped(true)
    setConfirm(null)
    anchor.current = null
    stopSelecting()
  }
  const stopSelecting = () => {
    setSelecting(false)
    setSelected(NONE)
    setAsk(null)
  }
  const select = (id: string, range: boolean) => {
    const i = photos.findIndex((p) => p.id === id)
    const on = !selected.has(id)
    let ids = [id]
    if (range && anchor.current !== null) {
      const [a, b] = [Math.min(anchor.current, i), Math.max(anchor.current, i)]
      ids = photos.slice(a, b + 1).map((p) => p.id)
    }
    anchor.current = i
    const next = new Set(selected)
    for (const x of ids) if (on) next.add(x); else next.delete(x)
    setSelected(next)
    setAsk(null)
  }
  const allSelected = photos.length > 0 && photos.every((p) => selected.has(p.id))
  const selectAll = () => {
    anchor.current = null
    setSelected(allSelected ? NONE : new Set(photos.map((p) => p.id)))
    setAsk(null)
  }
  const removeSelected = () => {
    const ids = [...selected]
    setGone((g) => new Set([...g, ...ids]))
    stopSelecting()
    startTransition(() => deletePhotos(slug, ids))
  }
  const removeTrip = () => startTransition(async () => {
    await deleteTrip(slug)
    router.push('/')
  })
  const act = (c: Change, save: () => Promise<unknown>) => startTransition(async () => { apply(c); await save() })

  const pick = (id: string, range: boolean) => {
    const i = photos.findIndex((p) => p.id === id)
    const on = !chosen.has(id)
    let ids = [id]
    if (range && anchor.current !== null) {
      const [a, b] = [Math.min(anchor.current, i), Math.max(anchor.current, i)]
      ids = photos.slice(a, b + 1).map((p) => p.id)
    }
    anchor.current = i
    const key = current
    act({ kind: 'pick', key, ids, on }, () => (key === EVERYONE ? setHiddenMany(slug, ids, !on) : setLinkPhotos(slug, key, ids, on)))
  }
  const all = photos.length > 0 && photos.every((p) => chosen.has(p.id))
  const pickAll = () => {
    const ids = photos.map((p) => p.id)
    const key = current
    const on = !all
    anchor.current = null
    act({ kind: 'pick', key, ids, on }, () => (key === EVERYONE ? setHiddenMany(slug, ids, !on) : setLinkPhotos(slug, key, ids, on)))
  }
  const setDl = (on: boolean) => {
    const key = current
    act({ kind: 'downloads', key, on }, () => (key === EVERYONE ? setDownloads(slug, on) : setLinkDownloads(slug, key, on)))
  }
  const setFront = (on: boolean) => {
    const vis = on ? 'public' : 'private'
    act({ kind: 'vis', vis }, () => setVisibility(slug, vis))
  }
  const rename = (name: string) => {
    const id = current
    act({ kind: 'name', id, name }, () => renameLink(slug, id, name))
  }
  const add = () => startTransition(async () => {
    const id = await createLink(slug)
    if (!id) return
    startTransition(() => {
      go(id)
      setSettings(true)
      setFocusName(true)
      if (window.matchMedia('(max-width: 700px)').matches) setSheet(true)
    })
  })
  const changePassword = () => {
    if (confirm !== 'password') return setConfirm('password')
    setConfirm(null)
    const id = current
    startTransition(() => newLinkPassword(slug, id))
  }
  const remove = () => {
    if (confirm !== 'delete') return setConfirm('delete')
    const id = current
    setConfirm(null)
    setSheet(false)
    go(ME)
    act({ kind: 'delete', id }, () => deleteLink(slug, id))
  }
  const extend = () => {
    const id = current
    act({ kind: 'expires', id, expires: extendedEnd(link!.expires) }, () => extendLink(slug, id))
  }
  const copy = async (what: 'link' | 'password') => {
    const path = link ? `/t/${link.token}` : `/trip/${slug}`
    await navigator.clipboard.writeText(what === 'password' ? link!.password : window.location.origin + path)
    setCopied(what)
    setTimeout(() => setCopied(null), 1800)
  }


  const shown = useMemo(() => (current === ME || mode === 'pick' ? photos : photos.filter((p) => chosen.has(p.id))), [photos, current, mode, chosen])
  // play shows what this audience sees
  const playing = useMemo(() => (current === ME ? photos : photos.filter((p) => chosen.has(p.id))), [photos, current, chosen])
  const rowsMode: RowsMode = current === ME ? 'me' : mode === 'pick' ? 'pick' : 'view'
  const everyone = current === EVERYONE
  const ended = !!link && linkEnded(link.expires)
  const copyable = everyone ? m.vis === 'public' : !ended
  const dl = m.downloads[current] ?? false

  const seg = (on: boolean, onClick: () => void, children: React.ReactNode) => (
    <button type="button" className="seg" aria-pressed={on} onClick={onClick}>{children}</button>
  )
  const copyBtn = (className: string) => copyable && <button type="button" className={className} onClick={() => copy('link')}>{copied === 'link' ? 'copied' : 'copy link'}</button>
  const passwordBtn = <button type="button" className="text-btn" onClick={changePassword}>{confirm === 'password' ? 'old password stops working. confirm' : 'new password'}</button>
  const password = link && !ended && (
    <>
      <span><span className="grey label">password</span><span className="password">{link.password}</span></span>
      <button type="button" className="text-btn" onClick={() => copy('password')}>{copied === 'password' ? 'copied' : 'copy password'}</button>
    </>
  )
  const deleteBtn = <button type="button" className="text-btn" onClick={remove}>{confirm === 'delete' ? 'link stops working. confirm' : 'delete link'}</button>
  const ends = link && (
    <>
      <span className="grey" suppressHydrationWarning>{ended ? 'ended' : 'ends'} {day(link.expires)}</span>
      <button type="button" className="text-btn" onClick={extend}>7 more days</button>
    </>
  )
  const front = (
    <label className="check">
      <input type="checkbox" checked={m.vis === 'public'} onChange={(e) => setFront(e.target.checked)} /> on the front page
    </label>
  )

  return (
    <>
      <header className="trip-head" data-reveal>
        <PlayList value={playing}>{title}</PlayList>
        <div className="controls audience">
          <div className="lenses" role="group" aria-label="who sees it">
            {seg(current === ME, () => go(ME), <>me <span className="n">{photos.length}</span></>)}
            {seg(everyone, () => go(EVERYONE), <><span className={`dot ${m.vis}`} aria-hidden="true" />everyone <span className="n">{m.sets[EVERYONE].size}</span></>)}
            {m.links.map((l) => {
              const over = linkEnded(l.expires)
              return (
                <button key={l.id} type="button" className="seg" aria-pressed={current === l.id} onClick={() => go(l.id)}>
                  <span className={`dot ${over ? 'ended' : 'link'}`} aria-hidden="true" />{l.name} <span className={over ? 'n over' : 'n'} suppressHydrationWarning>{over ? 'ended' : m.sets[l.id]?.size ?? 0}</span>
                </button>
              )
            })}
            <button type="button" className="text-btn" onClick={add}>+ new link</button>
          </div>
          <div className="end">
            {current === ME && selecting ? (
              ask === 'photos' ? (
                <>
                  <span>delete {count(selected.size)} for good?</span>
                  <button type="button" className="text-btn" onClick={removeSelected}>delete</button>
                  <button type="button" className="text-btn" onClick={() => setAsk(null)}>keep</button>
                </>
              ) : (
                <>
                  <span className="grey">{selected.size} chosen</span>
                  <button type="button" className="text-btn" onClick={selectAll}>{allSelected ? 'clear' : 'select all'}</button>
                  {selected.size > 0 && <button type="button" className="text-btn" onClick={() => setAsk('photos')}>delete {selected.size}</button>}
                  <button type="button" className="text-btn" onClick={stopSelecting}>done</button>
                </>
              )
            ) : current === ME ? (
              <>
                {up.adding && <span className="grey">{up.adding}</span>}
                {up.failed && <span className="grey">{up.failed}</span>}
                {(photos.length > 0 || up.pending.length > 0) && <button type="button" className="text-btn" onClick={() => fileInput.current?.click()}>add photos</button>}
                {photos.length > 0 && <button type="button" className="text-btn" onClick={() => { anchor.current = null; setSelecting(true) }}>select</button>}
              </>
            ) : (
              mode === 'pick' ? (
                <>
                  <span className="grey">{chosen.size} of {photos.length}</span>
                  <button type="button" className="text-btn" onClick={pickAll}>{all ? 'clear' : 'select all'}</button>
                  <button type="button" className="text-btn" onClick={() => go(current)}>done</button>
                </>
              ) : (
                <>
                  {photos.length > 0 && <button type="button" className="text-btn" onClick={() => go(current, 'pick')}>choose photos</button>}
                  <button type="button" className="text-btn not-phone" aria-expanded={settings} onClick={() => setSettings(!settings)}>settings</button>
                  {copyBtn('text-btn not-phone')}
                </>
              )
            )}
          </div>
        </div>
        {current !== ME && mode === 'preview' && settings && (
          <div className="settings" role="group" aria-label="settings">
            {everyone ? front : (
              <>
                <NameInput ref={inlineName} className="name-input" value={link!.name} onSave={rename} />
                {password && <span className="pair">{password}</span>}
                {passwordBtn}
                <span className="pair">{ends}</span>
              </>
            )}
            <label className="check">
              <input type="checkbox" checked={dl} onChange={(e) => setDl(e.target.checked)} /> allow downloads
            </label>
            {!everyone && deleteBtn}
          </div>
        )}
      </header>
      <input
        ref={fileInput}
        type="file"
        accept="image/jpeg"
        multiple
        className="file-input"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          if (e.target.files) up.add(e.target.files)
          e.target.value = ''
        }}
      />
      <div
        key={`${current}:${mode}`}
        className={[swapped && 'view-swap', current === ME && 'drop-zone', dropping && 'dropping'].filter(Boolean).join(' ') || undefined}
        onDragOverCapture={current === ME ? (e) => { if (hasFiles(e)) { e.preventDefault(); setDropping(true) } } : undefined}
        onDragLeave={current === ME ? (e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropping(false) } : undefined}
        onDropCapture={current === ME ? (e) => {
          if (!hasFiles(e)) return
          e.preventDefault()
          e.stopPropagation()
          setDropping(false)
          up.add(e.dataTransfer.files)
        } : undefined}
      >
        {current === ME && !photos.length && !up.pending.length ? (
          <div className="empty-add">
            <button type="button" className="text-btn" onClick={() => fileInput.current?.click()}>add photos</button>
          </div>
        ) : (
          <Rows
            slug={slug}
            photos={shown}
            mode={selecting ? 'pick' : rowsMode}
            order
            chosen={selecting ? selected : chosen}
            onPick={selecting ? select : pick}
            reveal={!swapped}
          />
        )}
        {current === ME && <PendingTiles pending={up.pending} />}
        {current === ME && !selecting && (
          <div className="trip-delete">
            {ask === 'trip' ? (
              <>
                <span className="ask">delete {name}{photos.length ? ` and its ${count(photos.length)}` : ''} for good?</span>
                <button type="button" className="text-btn" onClick={removeTrip}>delete</button>
                <button type="button" className="text-btn" onClick={() => setAsk(null)}>keep</button>
              </>
            ) : (
              <button type="button" className="text-btn grey" onClick={() => setAsk('trip')}>delete trip</button>
            )}
          </div>
        )}
        {current !== ME && mode === 'preview' && !shown.length && <p className="grey empty">nothing here yet</p>}
      </div>
      {current !== ME && (
        <>
          <div className="bar-space" />
          <div className="audience-bar" role="toolbar" aria-label={everyone ? 'everyone' : link!.name}>
            <label className="check">
              <input type="checkbox" checked={dl} onChange={(e) => setDl(e.target.checked)} /> downloads
            </label>
            <button type="button" className="text-btn push" onClick={() => setSheet(true)}>{everyone ? 'settings' : 'edit link'}</button>
            {copyBtn('fill-btn')}
          </div>
          <div className={`shade${sheet ? ' on' : ''}`} onClick={() => { setSheet(false); setConfirm(null) }} />
          <div className={`sheet${sheet ? ' on' : ''}`} role="dialog" aria-label={everyone ? 'everyone' : 'edit link'} inert={!sheet}>
            {everyone ? (
              <>
                <div className="sheet-label">everyone</div>
                <div className="line">{front}</div>
              </>
            ) : (
              <>
                <label className="sheet-label" htmlFor="link-name">link name</label>
                <NameInput ref={sheetName} id="link-name" className="sheet-name" value={link!.name} onSave={rename} />
                {password && <div className="line split">{password}</div>}
                <div className="line split">{ends}</div>
                <div className="line">{passwordBtn}</div>
                <div className="line">{deleteBtn}</div>
              </>
            )}
            <div className="foot"><button type="button" className="fill-btn" onClick={() => { setSheet(false); setConfirm(null) }}>done</button></div>
          </div>
        </>
      )}
    </>
  )
}

const count = (n: number) => `${n} ${n === 1 ? 'photo' : 'photos'}`

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }).toLowerCase()

function NameInput({ value, onSave, className, id, ref }: { value: string; onSave: (v: string) => void; className: string; id?: string; ref?: React.Ref<HTMLInputElement> }) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  const save = () => {
    const clean = text.trim()
    if (clean && clean !== value) onSave(clean)
    else setText(value)
  }
  return (
    <input
      ref={ref}
      id={id}
      className={className}
      aria-label="link name"
      value={text}
      maxLength={60}
      onChange={(e) => setText(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
    />
  )
}
