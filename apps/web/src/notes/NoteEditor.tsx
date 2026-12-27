import { dayWords, linkNote, noteName, pinNote, removeNote, type Day, type Note, type World } from '@lifemaxxing/core'
import { Link } from '@tanstack/react-router'
import { closeHistory } from '@tiptap/pm/history'
import { EditorContent, useEditor } from '@tiptap/react'
import { CalendarDays, ChevronLeft, Pin, PinOff, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { RoundButton } from '../parts/Button.tsx'
import { useAct } from '../planner/useAct.ts'
import { DaySheet } from './DaySheet.tsx'
import { contentOf, EMPTY, EXTENSIONS } from './text.ts'
import { Tools } from './Tools.tsx'
import { useWriting } from './useWriting.ts'

interface NoteEditorProps {
  world: World
  id: string
  /** Nothing yet, when it is a new one. */
  note: Note | undefined
  /** The day that a new one is for. */
  day: Day | null
  setDay: (id: string, day: Day | null) => void
}

const START = { type: 'doc', content: [{ type: 'paragraph' }] }

/** One note to read and to write. There is nothing to save by hand. */
export function NoteEditor({ world, id, note, day: dayOfNew, setDay }: NoteEditorProps) {
  const { act, tell } = useAct()
  const [title, setTitle] = useState(note?.title ?? '')
  const [isLinking, setIsLinking] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)
  const day = note ? note.day : dayOfNew
  const name = noteName(note ?? EMPTY)

  const { write, keep } = useWriting({
    id,
    note,
    day: dayOfNew,
    show({ title, body }) {
      if (title !== undefined) setTitle(title)
      if (!body || !editor || editor.isDestroyed) return
      const { from, to } = editor.state.selection
      // It can be taken back in the text with Ctrl+Z, so nothing that stood here is gone for good.
      editor
        .chain()
        .command(({ tr }) => Boolean(closeHistory(tr)))
        .setContent(contentOf({ body, plain: note?.plain ?? '' }), { emitUpdate: false })
        .setTextSelection({ from, to })
        .run()
    },
  })
  const editor = useEditor({
    extensions: EXTENSIONS,
    content: note ? contentOf(note) : START,
    editorProps: { attributes: { class: 'note-text', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Text' } },
    onUpdate: ({ editor }) => write({ text: editor.state.doc }),
  })

  // A new note waits for its first word. The page itself takes the keys when it opens, so this comes right after it.
  const [isNew] = useState(note === undefined)
  useEffect(() => {
    if (!isNew) return
    const frame = requestAnimationFrame(() => field.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [isNew])

  const link = (day: Day | null) => {
    keep()
    const step = act(
      (_, { rows }) => `${noteName(rows.notes.get(id) ?? EMPTY)} ${day ? `linked to ${dayWords(world, day)}` : 'has no day now'}`,
      (now) => linkNote(now, { id, day }),
    )
    if (!step && !note) setDay(id, day)
  }
  const pin = () => act(note?.pinned ? `${name} is not pinned any more` : `${name} pinned`, (now) => pinNote(now, { id, pinned: !note?.pinned }))
  const remove = () => {
    keep()
    tell(`${name} removed`, (now) => removeNote(now, { id }))
  }
  const closeDay = useCallback(() => setIsLinking(false), [])

  return (
    // It doesn't lean towards the mouse like other cards: words that are read and marked stand still.
    <section className="card note" aria-label="Note">
      <header className="note-head">
        <Link to="/notes" className="button button-round button-quiet note-back" aria-label="All notes" title="All notes">
          <ChevronLeft className="size-5" />
        </Link>
        {editor && <Tools editor={editor} />}
        <div className="note-acts">
          <button type="button" className="pill" onClick={() => setIsLinking(true)}>
            <CalendarDays className="size-4.5" aria-hidden="true" />
            {day ? dayWords(world, day) : 'Link to a day'}
          </button>
          <RoundButton label={note?.pinned ? 'Unpin' : 'Pin'} kind="quiet" disabled={!note} onClick={pin}>
            {note?.pinned ? <PinOff className="size-5" /> : <Pin className="size-5" />}
          </RoundButton>
          <RoundButton label="Remove" kind="quiet" disabled={!note} onClick={remove}>
            <Trash2 className="size-5" />
          </RoundButton>
        </div>
      </header>
      <textarea
        ref={field}
        className="note-title"
        rows={1}
        maxLength={300}
        placeholder="Title"
        aria-label="Title"
        value={title}
        onChange={({ target }) => {
          const text = target.value.replaceAll(/\s*\n\s*/g, ' ')
          setTitle(text)
          write({ title: text })
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
          event.preventDefault()
          // At once. The editor's own `focus` waits for the next picture, and the first letters would still go into the title.
          editor?.commands.setTextSelection(0)
          editor?.view.focus()
        }}
      />
      <EditorContent editor={editor} className="note-scroll" />
      <DaySheet world={world} id={isLinking ? id : null} day={day} onSave={link} onClose={closeDay} />
    </section>
  )
}
