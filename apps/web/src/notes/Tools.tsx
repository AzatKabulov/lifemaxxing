import { useEditorState, type ChainedCommands, type Editor } from '@tiptap/react'
import { Bold, Heading, List, ListChecks, ListOrdered, type LucideIcon } from 'lucide-react'
import { RoundButton } from '../parts/Button.tsx'

const TOOLS: { name: string; icon: LucideIcon; is: (editor: Editor) => boolean; run: (chain: ChainedCommands) => ChainedCommands }[] = [
  { name: 'Heading', icon: Heading, is: (editor) => editor.isActive('heading'), run: (chain) => chain.toggleHeading({ level: 2 }) },
  { name: 'Bold', icon: Bold, is: (editor) => editor.isActive('bold'), run: (chain) => chain.toggleBold() },
  { name: 'List', icon: List, is: (editor) => editor.isActive('bulletList'), run: (chain) => chain.toggleBulletList() },
  { name: 'Numbered list', icon: ListOrdered, is: (editor) => editor.isActive('orderedList'), run: (chain) => chain.toggleOrderedList() },
  { name: 'Checklist', icon: ListChecks, is: (editor) => editor.isActive('taskList'), run: (chain) => chain.toggleTaskList() },
]

/** The look of the text. "# ", "- ", "1. " and "[] " at the start of a line do the same. */
export function Tools({ editor }: { editor: Editor }) {
  const on = useEditorState({ editor, selector: ({ editor }) => TOOLS.map(({ is }) => is(editor)) })
  return (
    <div className="note-tools" role="toolbar" aria-label="Look of the text">
      {TOOLS.map(({ name, icon: Icon, run }, i) => (
        <RoundButton
          key={name}
          label={name}
          kind="quiet"
          aria-pressed={on[i]}
          // The keys stay in the text.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            run(editor.chain()).run()
            editor.view.focus()
          }}
        >
          <Icon className="size-5" />
        </RoundButton>
      ))}
    </div>
  )
}
