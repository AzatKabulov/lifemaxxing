import { dayWords, editedWords, hitsIn, noteName, previewOf, searchNotes, type Note, type World } from '@lifemaxxing/core'
import { Link } from '@tanstack/react-router'
import { CalendarDays, Pin, Search } from 'lucide-react'
import { memo, useDeferredValue, useMemo, useState, type KeyboardEvent } from 'react'
import { Card } from '../parts/Card.tsx'

/** A thousand rows would take a moment to draw. So the next ones come when the end is near. */
const MANY = 40

const STEP: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 }

/** Down goes from the field into the list and on, up goes back. */
function walk(event: KeyboardEvent<HTMLElement>) {
  const step = STEP[event.key]
  if (!step || event.ctrlKey || event.metaKey || event.altKey) return
  const stops = [...(event.currentTarget.closest('.note-list')?.querySelectorAll<HTMLElement>('input, .note-row') ?? [])]
  const next = stops[stops.indexOf(event.currentTarget) + step]
  if (!next) return
  event.preventDefault()
  next.focus()
}

interface NoteListProps {
  world: World
  /** The note that is open. */
  open: string | undefined
  search: string
  onSearch: (search: string) => void
  onOpen: (id: string) => void
}

/** All notes, and a field that finds them while you type. */
export function NoteList({ world, open, search, onSearch, onOpen }: NoteListProps) {
  // Typing goes first, the list follows.
  const wanted = useDeferredValue(search)
  const found = useMemo(() => searchNotes(world.rows, wanted), [world.rows, wanted])

  return (
    <Card label="All notes" className="note-list">
      <label className="note-search">
        <Search className="size-5" aria-hidden="true" />
        <input
          type="search"
          className="field"
          aria-label="Search your notes"
          placeholder="Search"
          value={search}
          onChange={({ target }) => onSearch(target.value)}
          onKeyDown={(event) => {
            walk(event)
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
            // What is typed right now, also when the list has not caught up yet.
            const [first] = searchNotes(world.rows, search)
            if (first) onOpen(first.id)
          }}
        />
      </label>
      <Rows world={world} notes={found} open={open} search={wanted} />
      <p className="sr-only" aria-live="polite">
        {wanted.trim() && `${found.length} found`}
      </p>
    </Card>
  )
}

interface RowsProps extends Pick<NoteListProps, 'world' | 'open' | 'search'> {
  notes: Note[]
}

const Rows = memo(function Rows({ world, notes, open, search }: RowsProps) {
  const [shown, setShown] = useState({ search, most: MANY })
  const most = shown.search === search ? shown.most : MANY

  if (notes.length === 0) {
    return <p className="note-none">{search.trim() ? 'Nothing found.' : 'No notes yet.'}</p>
  }
  return (
    <ul className="note-rows" tabIndex={-1}>
      {notes.slice(0, most).map((note) => (
        <Row key={note.id} world={world} note={note} isOpen={note.id === open} search={search} />
      ))}
      {notes.length > most && <End key={most} onSeen={() => setShown({ search, most: most + MANY })} />}
    </ul>
  )
})

/** The end of what is drawn so far. */
function End({ onSeen }: { onSeen: () => void }) {
  return (
    <li
      aria-hidden="true"
      ref={(end) => {
        if (!end) return
        const watch = new IntersectionObserver(([seen]) => seen?.isIntersecting && onSeen(), { root: end.parentElement, rootMargin: '600px' })
        watch.observe(end)
        return () => watch.disconnect()
      }}
    />
  )
}

/** What was searched is marked in it. */
const Marked = ({ text, search }: { text: string; search: string }) =>
  hitsIn(text, search).map(({ text, isHit }, i) => (isHit ? <mark key={i}>{text}</mark> : text))

interface RowProps {
  world: World
  note: Note
  isOpen: boolean
  search: string
}

function Row({ world, note, isOpen, search }: RowProps) {
  const preview = previewOf(note, search)
  return (
    <li>
      <Link to="/notes" search={{ note: note.id }} className="note-row" aria-current={isOpen ? 'true' : undefined} onKeyDown={walk}>
        <b>
          <Marked text={noteName(note)} search={search} />
        </b>
        {preview && (
          <span className="note-preview">
            <Marked text={preview} search={search} />
          </span>
        )}
        <small>
          {note.pinned && (
            <>
              <Pin className="size-4" aria-hidden="true" />
              <span className="sr-only">Pinned.</span>
            </>
          )}
          {editedWords(world, note)}
          {note.day && (
            <span className="note-day">
              <CalendarDays className="size-4" aria-hidden="true" />
              <span className="sr-only">For</span> {dayWords(world, note.day)}
            </span>
          )}
        </small>
      </Link>
    </li>
  )
}
