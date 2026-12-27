import { useState } from 'react'
import '../look/notes.css'
import { NoteEditor } from '../notes/NoteEditor.tsx'
import { NoteList } from '../notes/NoteList.tsx'
import { useOpenNote } from '../notes/useOpenNote.ts'
import { Button } from '../parts/Button.tsx'
import { usePlannerState } from '../planner/usePlanner.ts'
import { useWorld } from '../planner/useWorld.ts'
import { Waiting } from '../planner/Waiting.tsx'
import { PageHead } from '../shell/PageHead.tsx'

/** All notes on the left, the open one on the right. */
export function NotesPage() {
  const world = useWorld()
  const isThere = usePlannerState(({ rows }) => rows !== null)
  const [search, setSearch] = useState('')
  const { id, day, open, start, setDay } = useOpenNote()
  const note = id ? world.rows.notes.get(id) : undefined
  // One that was removed closes by itself, and opens again when that is undone.
  const shown = note?.deleted_at ? undefined : id

  const startNew = () => {
    setSearch('')
    start()
  }
  return (
    <>
      <PageHead title="Notes">
        {isThere && (
          <Button kind="strong" onClick={startNew}>
            New note
          </Button>
        )}
      </PageHead>
      {isThere ? (
        <div className="notes" data-open={shown ? '' : undefined}>
          <NoteList world={world} open={shown} search={search} onSearch={setSearch} onOpen={open} />
          {shown ? (
            <NoteEditor key={shown} world={world} id={shown} note={note} day={day} setDay={setDay} />
          ) : (
            <section className="card note note-closed">
              <p>Pick a note, or write a new one.</p>
            </section>
          )}
        </div>
      ) : (
        <Waiting>
          <div className="notes">
            <div className="card quiet" />
            <div className="card quiet note" />
          </div>
        </Waiting>
      )}
    </>
  )
}
