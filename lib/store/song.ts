import type { Song } from '../types'
import { songName, songType } from '../song'
import { contentVersion } from '../util'

/** The record for an uploaded song file; null if it isn't an mp3 or m4a. */
export function newSong(fileName: string, seconds: number, data: Buffer): Song | null {
  const type = songType(data)
  return type && { name: songName(fileName), type, version: contentVersion(data), bytes: data.length, seconds, start: 0 }
}
