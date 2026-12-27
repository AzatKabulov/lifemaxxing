import type { Note, NoteBody } from '@lifemaxxing/core'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Placeholder } from '@tiptap/extensions'
import { getSchema, type JSONContent } from '@tiptap/react'
import { StarterKit } from '@tiptap/starter-kit'

/** What a note can have in it: words, headings, three kinds of lists, quotes, and links that open in a new tab. */
export const EXTENSIONS = [
  // `trailingNode` would add an empty line below a list, and then a click alone would change the note.
  StarterKit.configure({ heading: { levels: [1, 2, 3] }, horizontalRule: false, dropcursor: false, gapcursor: false, trailingNode: false }),
  TaskList,
  TaskItem.configure({ nested: true, a11y: { checkboxLabel: ({ textContent }) => textContent || 'Empty line' } }),
  Placeholder.configure({ placeholder: 'Write something down' }),
]

const schema = getSchema(EXTENSIONS)

/** The text of a note for the editor. What it can't read, from a newer version of the site for example, comes as plain words. */
export function contentOf({ body, plain }: { body: NoteBody; plain: string }): JSONContent {
  try {
    schema.nodeFromJSON(body).check()
    return body
  } catch {
    const lines = plain.split('\n').filter(Boolean)
    return { type: 'doc', content: [...lines.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })), ...(lines.length > 0 ? [] : [{ type: 'paragraph' }])] }
  }
}

export const EMPTY: Pick<Note, 'title' | 'body' | 'plain'> = { title: '', body: {}, plain: '' }
