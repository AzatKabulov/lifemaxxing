import { noteName, notesOn, type Day, type World } from '@lifemaxxing/core'
import { Link } from '@tanstack/react-router'
import { NotebookPen } from 'lucide-react'

/** The notes that are linked to this day. */
export function DayNotes({ world, day }: { world: World; day: Day }) {
  const notes = notesOn(world.rows, day)
  if (notes.length === 0) return null
  return (
    <ul className="day-notes" aria-label="Notes of this day">
      {notes.map((note) => (
        <li key={note.id}>
          <Link to="/notes" search={{ note: note.id }} className="pill">
            <NotebookPen className="size-4.5 flex-none" aria-hidden="true" />
            <span>{noteName(note)}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
