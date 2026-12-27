import { cut, oneLine } from './actions.ts'
import { add, set, type Action, type Tables, type World } from './changes.ts'
import { byText, dayStartOf } from './day.ts'
import type { JsonObject, Note } from './rows.ts'
import { lifeDay, minutesOfDay, type Day } from './time.ts'
import { clockWords, dayWords } from './words.ts'

// Notes: written, found, pinned, and linked to a day.

/** The text with its headings and lists: a tree of blocks, the way the editor keeps it. Nothing here needs the editor. */
export type NoteBody = JsonObject

const LONGEST = { title: 300, plain: 200_000 }

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------
interface Part {
  type?: unknown
  text?: unknown
  content?: unknown
}

const partsOf = ({ content }: Part): Part[] =>
  Array.isArray(content) ? content.filter((part): part is Part => typeof part === 'object' && part !== null) : []

const isInline = ({ type }: Part) => type === 'text' || type === 'hardBreak'

function linesOf(block: Part): string[] {
  const parts = partsOf(block)
  if (!parts.some(isInline)) return parts.flatMap(linesOf)
  return parts.map(({ text, type }) => (type === 'hardBreak' ? '\n' : typeof text === 'string' ? text : '')).join('').split('\n')
}

/** Only the words, one line for each paragraph and each point of a list. Empty lines are left out. */
export const plainOf = (body: NoteBody): string =>
  linesOf(body)
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n')

/** Every text in it the way the database takes it. */
function clean<Value>(value: Value): Value {
  if (typeof value === 'string') return cut(value, value.length) as Value
  if (Array.isArray(value)) return value.map(clean) as Value
  if (typeof value !== 'object' || value === null) return value
  return Object.fromEntries(Object.entries(value).map(([name, inner]) => [name, clean(inner)])) as Value
}

type Words = Pick<Note, 'title' | 'plain'>

const hasWords = ({ title, plain }: Words) => title !== '' || plain !== ''

/** What it is called: its title, else its first line. */
export const noteName = ({ title, plain }: Words): string => title || oneLine(plain.split('\n', 1)[0]!) || 'New note'

/** When it was written: "10:00" today, else "yesterday" or "Fri 12 Mar". */
export function editedWords(world: World, { edited_at }: Note): string {
  const at = new Date(edited_at)
  const words = dayWords(world, lifeDay(at, world.timezone, dayStartOf(world.rows)))
  return words === 'today' ? clockWords(world.rows, minutesOfDay(at, world.timezone)) : words
}

// ---------------------------------------------------------------------------
// The list
// ---------------------------------------------------------------------------
const byEdited = (a: Note, b: Note) => byText(b.edited_at, a.edited_at) || byText(a.id, b.id)

/** All notes: first the pinned ones, then the last one that was written in. A note without any words is not there. */
export const notesOf = (rows: Tables): Note[] =>
  [...rows.notes.values()]
    .filter((note) => !note.deleted_at && hasWords(note))
    .toSorted((a, b) => Number(b.pinned) - Number(a.pinned) || byEdited(a, b))

export const notesOn = (rows: Tables, day: Day): Note[] => notesOf(rows).filter((note) => note.day === day)

// ---------------------------------------------------------------------------
// Finding
// ---------------------------------------------------------------------------
/** Small letters without accents. Every letter stays one letter, so a place in it is the same place in the text. */
const fold = (text: string): string =>
  text.replaceAll(/[^\0-\u007F]/g, (letter) => letter.normalize('NFD').charAt(0).toLowerCase().charAt(0)).toLowerCase()

/** What is searched, worked out once for every note. A changed note is a new object. */
const folded = new WeakMap<Note, { title: string; plain: string }>()

function foldedOf(note: Note) {
  let known = folded.get(note)
  if (!known) {
    known = { title: fold(note.title), plain: fold(note.plain) }
    folded.set(note, known)
  }
  return known
}

const wordsOf = (search: string): string[] => fold(search.normalize('NFC')).split(/\s+/).filter(Boolean)

/** The notes that have every word, those with all of them in the title first. Without a word it is the whole list. */
export function searchNotes(rows: Tables, search: string): Note[] {
  const words = wordsOf(search)
  if (words.length === 0) return notesOf(rows)
  const found = [...rows.notes.values()].filter((note) => {
    if (note.deleted_at) return false
    const { title, plain } = foldedOf(note)
    return words.every((word) => title.includes(word) || plain.includes(word))
  })
  const isInTitle = (note: Note) => words.every((word) => foldedOf(note).title.includes(word))
  return found
    .map((note) => ({ note, first: isInTitle(note) }))
    .toSorted((a, b) => Number(b.first) - Number(a.first) || byEdited(a.note, b.note))
    .map(({ note }) => note)
}

const PREVIEW = 200
/** Lines after each other: "Tent, map, socks". A line that ends with a full stop needs no comma. */
const flat = (lines: string) => lines.replaceAll(/([.,:;!?…])\n/g, '$1 ').replaceAll('\n', ', ')
/** So many letters stand before the first hit, so one sees what it is about. */
const BEFORE = 40

/** A bit of its text: from the start, or around what was searched. The first line is left out when it is the name. */
export function previewOf(note: Words, search = ''): string {
  const rest = note.title ? note.plain : note.plain.slice(note.plain.split('\n', 1)[0]!.length + 1)
  const start = oneLine(flat(rest), PREVIEW)
  const words = wordsOf(search)
  if (words.length === 0 || words.some((word) => fold(start).includes(word))) return start

  const text = flat(note.plain)
  const places = words.map((word) => fold(text).indexOf(word)).filter((place) => place >= 0)
  if (places.length === 0) return start
  const from = Math.min(...places) - BEFORE
  if (from <= 0) return oneLine(text, PREVIEW)
  return `… ${oneLine(text.slice(text.indexOf(' ', from) + 1), PREVIEW)}`
}

export interface Piece {
  text: string
  isHit: boolean
}

/** A text cut into what was searched and the rest, to mark it. */
export function hitsIn(text: string, search: string): Piece[] {
  const letters = fold(text)
  const isHit = Array.from({ length: text.length }, () => false)
  for (const word of wordsOf(search)) {
    for (let at = letters.indexOf(word); at >= 0; at = letters.indexOf(word, at + 1)) isHit.fill(true, at, at + word.length)
  }
  const pieces: Piece[] = []
  for (let from = 0; from < text.length; ) {
    let to = from + 1
    while (to < text.length && isHit[to] === isHit[from]) to += 1
    pieces.push({ text: text.slice(from, to), isHit: isHit[from]! })
    from = to
  }
  return pieces
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------
export interface Writing {
  id: string
  title?: string
  body?: NoteBody
  /** Only for a new note: the day it is linked to from the start. */
  day?: Day | null | undefined
}

/**
 * Keeps what was written. A new note is there with its first word, not before. One that was removed in the meantime,
 * in another tab for example, comes back: what somebody writes is never thrown away.
 */
export const saveNote: Action<Writing> = (world, { id, title, body, day = null }) => {
  const words: Partial<Note> = {
    ...(title !== undefined && { title: oneLine(title, LONGEST.title) }),
    ...(body !== undefined && { body: clean(body), plain: cut(plainOf(body).normalize('NFC'), LONGEST.plain) }),
  }
  const edited_at = world.now.toISOString()
  const note = world.rows.notes.get(id)
  if (!note) return hasWords({ title: '', plain: '', ...words }) ? [add(world, 'notes', { id, ...words, day, edited_at })] : []
  return set('notes', note, words).length > 0 ? set('notes', note, { ...words, edited_at, deleted_at: null }) : []
}

const findNote = ({ rows }: World, id: string): Note | undefined => {
  const note = rows.notes.get(id)
  return note?.deleted_at ? undefined : note
}

const change = (world: World, id: string, fields: Partial<Note>) => {
  const note = findNote(world, id)
  return note ? set('notes', note, fields) : []
}

export const pinNote: Action<{ id: string; pinned: boolean }> = (world, { id, pinned }) => change(world, id, { pinned })

export const linkNote: Action<{ id: string; day: Day | null }> = (world, { id, day }) => change(world, id, { day })

export const removeNote: Action<{ id: string }> = (world, { id }) => change(world, id, { deleted_at: world.now.toISOString() })
