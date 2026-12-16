// Plays a trip's song, for the slideshow and for choosing where it starts. Fades go through web
// audio: iPhones ignore the volume of an audio element.
import type { SongProps } from '@/lib/access'

const IN = 2 // seconds
const OUT = 3
const DIP = 0.3

export interface Player {
  play(): void
  pause(): void
  mute(on: boolean): void
  /** Moves the start point, and the song with it. */
  seek(start: number): void
  stop(fade?: number): void
}

let current: Player | null = null

/** Must run inside a click. One song at a time: starting another stops this one. `onTime` gets the
 *  position while it plays, and null once it has stopped. */
export function playSong(song: Pick<SongProps, 'src' | 'start'>, onTime?: (seconds: number | null) => void): Player {
  current?.stop()
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
  if (session) session.type = 'playback' // plays with the phone's silent switch on

  const audio = new Audio(song.src)
  const ctx = new AudioContext()
  const level = ctx.createGain()
  const sound = ctx.createGain()
  level.gain.value = 0
  ctx.createMediaElementSource(audio).connect(level).connect(sound).connect(ctx.destination)

  let start = song.start
  let wanted = true // playing, as far as the listener is concerned
  let rise = IN
  let ending = false
  let closed = false
  let timer: number | undefined

  const ramp = (node: GainNode, to: number, seconds: number) => {
    const now = ctx.currentTime
    node.gain.cancelScheduledValues(now)
    node.gain.setValueAtTime(node.gain.value, now)
    node.gain.linearRampToValueAtTime(to, now + seconds)
  }
  const go = () => {
    ctx.resume().catch(() => {})
    audio.play().catch(() => {})
  }
  const toStart = () => { audio.currentTime = start }
  const onVisible = () => {
    if (document.hidden) audio.pause()
    else if (wanted) go()
  }

  audio.addEventListener('loadedmetadata', toStart, { once: true })
  audio.addEventListener('playing', () => {
    if (!wanted || ending) return
    ramp(level, 1, rise)
    rise = DIP
  })
  audio.addEventListener('timeupdate', () => {
    if (closed) return
    onTime?.(audio.currentTime)
    const left = audio.duration - audio.currentTime
    if (wanted && !ending && left < OUT) {
      ending = true
      ramp(level, 0, left)
    }
  })
  // shorter than the slideshow: again, from the start point. Safari plays from 0 if asked before the
  // seek is done
  audio.addEventListener('ended', () => {
    ending = false
    rise = IN
    audio.addEventListener('seeked', () => { if (wanted) go() }, { once: true })
    toStart()
  })
  document.addEventListener('visibilitychange', onVisible)
  go()

  const player: Player = {
    play() {
      if (closed) return
      wanted = true
      ending = false
      clearTimeout(timer)
      if (audio.paused) go()
      else ramp(level, 1, DIP)
    },
    pause() {
      if (closed) return
      wanted = false
      ramp(level, 0, DIP)
      timer = window.setTimeout(() => audio.pause(), DIP * 1000)
    },
    mute(on) {
      if (!closed) ramp(sound, on ? 0 : 1, DIP)
    },
    seek(to) {
      start = to
      if (closed || audio.readyState < 1) return
      ending = false
      toStart()
      if (wanted) ramp(level, 1, DIP)
    },
    stop(fade = 0) {
      if (closed) return
      wanted = false
      ramp(level, 0, fade)
      clearTimeout(timer)
      const end = () => {
        closed = true
        document.removeEventListener('visibilitychange', onVisible)
        audio.pause()
        audio.removeAttribute('src')
        audio.load()
        ctx.close().catch(() => {})
        if (session) session.type = 'auto'
        if (current === player) current = null
        onTime?.(null)
      }
      if (fade) timer = window.setTimeout(end, fade * 1000)
      else end()
    },
  }
  current = player
  return player
}
