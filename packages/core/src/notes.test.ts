import { describe, expect, test } from 'vitest'
import { set, undo, type World } from './changes.ts'
import { exportOf } from './exporting.ts'
import {
  editedWords, hitsIn, linkNote, noteName, notesOf, notesOn, pinNote, plainOf, previewOf, removeNote, saveNote, searchNotes, type NoteBody,
} from './notes.ts'
import type { Note } from './rows.ts'
import { after, startedWorld } from './testing.ts'

const TODAY = '2027-03-10'

const words = (text: string) => ({ type: 'text', text })
const line = (...content: object[]) => ({ type: 'paragraph', content })
const doc = (...content: object[]): NoteBody => ({ type: 'doc', content })
/** A body with one paragraph for each line. */
const text = (lines: string): NoteBody => doc(...lines.split('\n').map((one) => (one ? line(words(one)) : { type: 'paragraph' })))

const at = (world: World, time: string): World => ({ ...world, now: new Date(`${time}.000Z`) })
const idOf = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`

/** A world with these notes, each one written a minute after the one before. */
function withNotes(...notes: { title?: string; body?: string; day?: string }[]): World {
  let world = startedWorld()
  for (const [i, { title = '', body = '', day }] of notes.entries()) {
    world = at(world, `2027-03-10T10:${String(i).padStart(2, '0')}:00`)
    world = after(world, saveNote(world, { id: idOf(i + 1), title, body: text(body), day }))
  }
  return world
}
const note = (world: World, n = 1): Note => world.rows.notes.get(idOf(n))!
const names = (notes: readonly Note[]) => notes.map(noteName)

describe('the plain words of a note', () => {
  test('are its lines, without headings, lists and bold', () => {
    const body = doc(
      { type: 'heading', attrs: { level: 1 }, content: [words('Trip')] },
      line(words('Take '), { ...words('warm'), marks: [{ type: 'bold' }] }, words(' socks')),
      { type: 'paragraph' },
      { type: 'bulletList', content: [{ type: 'listItem', content: [line(words('Tent'))] }, { type: 'listItem', content: [line(words('Map'))] }] },
      { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: true }, content: [line(words('Book it'), { type: 'hardBreak' }, words('soon'))] }] },
    )
    expect(plainOf(body)).toBe('Trip\nTake warm socks\nTent\nMap\nBook it\nsoon')
  })

  test('of nothing are nothing, also when it is something strange', () => {
    for (const body of [{}, doc(), doc({ type: 'paragraph' }), { content: 'x' }, { content: [null, 5] }]) expect(plainOf(body)).toBe('')
  })
})

describe('writing', () => {
  test('makes a note with the first word, and changes it from then on', () => {
    const empty = startedWorld()
    expect(saveNote(empty, { id: idOf(1), title: ' ', body: doc({ type: 'paragraph' }) })).toEqual([])
    const world = after(empty, saveNote(empty, { id: idOf(1), title: 'Trip', body: text('Tent') }))
    expect(note(world)).toMatchObject({ title: 'Trip', body: text('Tent'), plain: 'Tent', pinned: false, day: null, edited_at: '2027-03-10T09:00:00.000Z' })

    const later = at(world, '2027-03-10T11:00:00')
    const changes = saveNote(later, { id: idOf(1), body: text('Tent\nMap') })
    expect(changes).toHaveLength(1)
    expect(note(after(later, changes))).toMatchObject({ title: 'Trip', plain: 'Tent\nMap', edited_at: '2027-03-10T11:00:00.000Z' })
  })

  test('the same words again are no change', () => {
    const world = withNotes({ title: 'Trip', body: 'Tent' })
    expect(saveNote(at(world, '2027-03-10T12:00:00'), { id: idOf(1), title: 'Trip ', body: text('Tent') })).toEqual([])
  })

  test('a day is only for a new note: writing on never brings it back', () => {
    const world = withNotes({ title: 'Trip', day: TODAY })
    expect(note(world).day).toBe(TODAY)
    const free = after(world, linkNote(world, { id: idOf(1), day: null }))
    expect(note(after(free, saveNote(free, { id: idOf(1), title: 'Trips', day: TODAY })))).toMatchObject({ title: 'Trips', day: null })
  })

  test('nothing that the database refuses gets in, and nothing is lost for it', () => {
    const world = startedWorld()
    const long = 'word '.repeat(60_000)
    const saved = note(after(world, saveNote(world, { id: idOf(1), title: 'x'.repeat(400), body: text(`a\u0000b \uD83D ${long}`) })))
    expect(saved.title).toHaveLength(300)
    expect(saved.plain).toHaveLength(200_000)
    expect(plainOf(saved.body)).toBe(`ab \uFFFD ${long}`.trimEnd())
    expect(JSON.stringify(saved.body)).not.toMatch(/\\u0000|\\ud83d/i)
  })

  test('in a note that was removed meanwhile brings it back', () => {
    const world = withNotes({ title: 'Trip' })
    const gone = after(world, removeNote(world, { id: idOf(1) }))
    expect(notesOf(gone.rows)).toEqual([])
    expect(saveNote(gone, { id: idOf(1), title: 'Trip' })).toEqual([])
    const back = after(gone, saveNote(gone, { id: idOf(1), title: 'Trip to the sea' }))
    expect(names(notesOf(back.rows))).toEqual(['Trip to the sea'])
  })

  test('everything can be taken back', () => {
    const world = withNotes({ title: 'Trip', body: 'Tent' })
    for (const act of [
      saveNote(world, { id: idOf(1), title: 'Party', body: text('Cake') }),
      pinNote(world, { id: idOf(1), pinned: true }),
      linkNote(world, { id: idOf(1), day: TODAY }),
      removeNote(world, { id: idOf(1) }),
    ]) {
      expect(act).toHaveLength(1)
      const changed = after(world, act)
      expect(note(after(changed, undo(changed, act)))).toEqual(note(world))
    }
  })

  test('pinning and linking are not writing, and need a note', () => {
    const world = at(withNotes({ title: 'Trip' }), '2027-03-11T09:00:00')
    const pinned = after(world, pinNote(world, { id: idOf(1), pinned: true }))
    expect(note(pinned)).toMatchObject({ pinned: true, edited_at: note(world).edited_at })
    expect(note(after(world, linkNote(world, { id: idOf(1), day: TODAY })))).toMatchObject({ day: TODAY, edited_at: note(world).edited_at })
    for (const act of [pinNote(world, { id: idOf(9), pinned: true }), linkNote(world, { id: idOf(9), day: TODAY }), removeNote(world, { id: idOf(9) })]) {
      expect(act).toEqual([])
    }
  })
})

describe('the list', () => {
  test('has the pinned notes first, then the last one that was written in', () => {
    const world = withNotes({ title: 'One' }, { title: 'Two' }, { title: 'Three' })
    expect(names(notesOf(world.rows))).toEqual(['Three', 'Two', 'One'])
    const pinned = after(world, pinNote(world, { id: idOf(1), pinned: true }))
    expect(names(notesOf(pinned.rows))).toEqual(['One', 'Three', 'Two'])
    const later = at(pinned, '2027-03-10T12:00:00')
    expect(names(notesOf(after(later, saveNote(later, { id: idOf(2), body: text('More') })).rows))).toEqual(['One', 'Two', 'Three'])
  })

  test('leaves out what was removed and what has no words left', () => {
    const world = withNotes({ title: 'One' }, { title: 'Two' }, { body: 'Three' })
    const removed = after(world, removeNote(world, { id: idOf(1) }))
    const emptied = after(removed, saveNote(removed, { id: idOf(2), title: '', body: {} }))
    expect(names(notesOf(emptied.rows))).toEqual(['Three'])
  })

  test('of a day has only its own notes', () => {
    const world = withNotes({ title: 'One', day: TODAY }, { title: 'Two', day: '2027-03-11' }, { title: 'Three', day: TODAY }, { title: 'Four' })
    expect(names(notesOn(world.rows, TODAY))).toEqual(['Three', 'One'])
    expect(notesOn(world.rows, '2027-03-12')).toEqual([])
  })

  test('a note without a title is called like its first line', () => {
    const world = withNotes({ body: '\nBuy a tent\nand a map' }, { title: 'Trip', body: 'Buy a tent\nand a map' })
    expect(noteName(note(world))).toBe('Buy a tent')
    expect(previewOf(note(world))).toBe('and a map')
    expect(previewOf(note(world, 2))).toBe('Buy a tent, and a map')
    expect(noteName({ ...note(world), title: '', plain: '' })).toBe('New note')
  })

  test('says when it was written: a time today, else a day', () => {
    const world = withNotes({ title: 'Trip' })
    expect(editedWords(world, note(world))).toBe('10:00')
    expect(editedWords(at(world, '2027-03-11T09:00:00'), note(world))).toBe('yesterday')
    expect(editedWords(at(world, '2027-03-20T09:00:00'), note(world))).toBe('Wed 10 Mar')
    // Half past one at night still belongs to the evening before.
    expect(editedWords(at(world, '2027-03-11T01:30:00'), note(world))).toBe('10:00')
  })
})

describe('finding', () => {
  const world = withNotes(
    { title: 'Trip to the sea', body: 'Tent, map and warm socks' },
    { title: 'Shopping', body: 'Socks for the trip' },
    { title: 'Café list', body: 'Crème brûlée\nЁлка' },
  )
  const found = (search: string) => names(searchNotes(world.rows, search))

  test('needs every word, anywhere, in any order and also in the middle of a word', () => {
    expect(found('socks')).toEqual(['Shopping', 'Trip to the sea'])
    expect(found('sock trip')).toEqual(['Shopping', 'Trip to the sea'])
    expect(found('ocks TENT')).toEqual(['Trip to the sea'])
    expect(found('socks brulee')).toEqual([])
  })

  test('a note with the words in its title comes first', () => {
    expect(found('trip')).toEqual(['Trip to the sea', 'Shopping'])
  })

  test('accents and big letters make no difference, however they were typed', () => {
    for (const search of ['cafe', 'CAFÉ', 'cafe\u0301', 'creme brulee', 'елка', 'ЁЛКА']) expect(found(search)).toEqual(['Café list'])
  })

  test('nothing typed finds everything, like the list', () => {
    expect(found('  ')).toEqual(names(notesOf(world.rows)))
  })

  test('never finds a removed note', () => {
    const gone = after(world, removeNote(world, { id: idOf(2) }))
    expect(names(searchNotes(gone.rows, 'socks'))).toEqual(['Trip to the sea'])
  })

  test('the preview begins shortly before the first hit', () => {
    const long = { ...note(world), plain: `${'many words before it '.repeat(20)}then the lighthouse and more` }
    expect(previewOf(long, 'LIGHTHOUSE')).toMatch(/^… .{0,40}lighthouse and more$/)
    expect(previewOf(long, 'trip')).toMatch(/^many words before it/)
    expect(previewOf(note(world), 'socks')).toBe('Tent, map and warm socks')
  })

  test('marks every hit, and all pieces together are the text again', () => {
    expect(hitsIn('Crème brûlée', 'creme LÉ')).toEqual([
      { text: 'Crème', isHit: true },
      { text: ' brû', isHit: false },
      { text: 'lé', isHit: true },
      { text: 'e', isHit: false },
    ])
    expect(hitsIn('banana', 'ana nan')).toEqual([{ text: 'b', isHit: false }, { text: 'anana', isHit: true }])
    expect(hitsIn('Trip', '')).toEqual([{ text: 'Trip', isHit: false }])
    expect(hitsIn('İstanbul 😀 İ', 'istanbul').map(({ text: piece }) => piece).join('')).toBe('İstanbul 😀 İ')
  })
})

test('the download has every note with its words and its form, but no empty ones', () => {
  const world = withNotes({ title: 'Trip', body: 'Tent', day: TODAY }, { title: 'Gone' }, { title: 'Emptied' })
  const removed = after(world, removeNote(world, { id: idOf(2) }))
  const { tables } = exportOf(after(removed, set('notes', note(removed, 3), { title: '' })))
  expect(tables.notes).toEqual([
    {
      id: idOf(1), created_at: '2027-03-10T10:00:00.000Z', title: 'Trip', body: text('Tent'), plain: 'Tent', pinned: false, day: TODAY,
      edited_at: '2027-03-10T10:00:00.000Z',
    },
  ])
  expect(exportOf(withNotes({ body: 'Only words' })).tables.notes).toMatchObject([{ plain: 'Only words' }])
})

test('1,000 long notes are searched within a frame, for every letter that is typed', () => {
  const start = startedWorld()
  const [one] = withNotes({ title: 'Trip', body: 'x' }).rows.notes.values()
  const filler = 'some words about a day at the sea, with tea and a good book. '.repeat(40)
  const notes = Array.from({ length: 1000 }, (_, i): Note => ({ ...one!, id: idOf(i), title: `Note ${i}`, plain: `${filler} number${i} über` }))
  const rows = { ...start.rows, notes: new Map(notes.map((each) => [each.id, each])) }
  // The first letter reads all notes once.
  searchNotes(rows, 'n')
  const typed = 'number77 uber'
  const times = Array.from(typed, (_, i) => {
    const from = Date.now()
    searchNotes(rows, typed.slice(0, i + 1))
    return Date.now() - from
  })
  expect(searchNotes(rows, typed)).toHaveLength(11)
  expect(times.toSorted((a, b) => a - b)[Math.floor(times.length / 2)]).toBeLessThan(16)
})
