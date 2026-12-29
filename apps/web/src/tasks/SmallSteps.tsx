import { addSmallStep, changeItem, moveSmallStep, removeItem, smallStepsOf, tickSmallStep, type Item, type World } from '@lifemaxxxing/core'
import { ArrowUp, Plus, X } from 'lucide-react'
import { useRef, useState, type KeyboardEvent } from 'react'
import { burst } from '../look/effects.ts'
import { play } from '../look/sounds.ts'
import { onePress, RoundButton } from '../parts/Button.tsx'
import { Tick } from '../parts/CheckLine.tsx'
import { Caption } from '../parts/Field.tsx'
import { useAct } from '../planner/useAct.ts'
import { useLast } from './useLast.ts'

const NONE: readonly Item[] = []

/** The small steps of a task, in its sheet. Everything here counts at once, also when the sheet is closed with Esc. */
export function SmallSteps({ world, task }: { world: World; task: Item }) {
  const { tell } = useAct()
  const steps = smallStepsOf(world.rows).get(task.id) ?? NONE
  const [text, setText] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)

  const add = () => {
    const title = text.trim()
    if (title && tell(`${title} added`, (now) => addSmallStep(now, { parent_id: task.id, title }))) setText('')
  }
  useLast(add)
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    // An empty field lets Enter close the sheet, like in the other fields.
    if (!text.trim()) return
    event.preventDefault()
    add()
  }

  const done = steps.filter(({ status }) => status === 'done').length
  return (
    <div ref={box} role="group" aria-label="Small steps">
      <Caption aria-hidden="true">
        Small steps{steps.length > 0 && `, ${done} of ${steps.length} done`}
      </Caption>
      {steps.length > 0 && (
        <ul className="mb-3">
          {steps.map((step, i) => (
            <SmallStep key={step.id} step={step} isFirst={i === 0} onGone={() => field.current?.focus()} />
          ))}
        </ul>
      )}
      <div className="flex items-center gap-2">
        <input
          ref={field}
          className="field"
          aria-label="New small step"
          placeholder={steps.length > 0 ? 'And then?' : 'What is the first one?'}
          enterKeyHint="done"
          autoComplete="off"
          maxLength={300}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
          onBlur={add}
        />
        <RoundButton
          label="Add this small step"
          kind="white"
          onClick={() => {
            add()
            field.current?.focus()
          }}
        >
          <Plus className="size-5" />
        </RoundButton>
      </div>
    </div>
  )
}

interface SmallStepProps {
  step: Item
  isFirst: boolean
  /** It was removed, and with it the button that had the keys. */
  onGone: () => void
}

function SmallStep({ step, isFirst, onGone }: SmallStepProps) {
  const { act, tell } = useAct()
  const { id, title } = step
  const isDone = step.status === 'done'
  /** Its name while it is being changed. */
  const [typed, setTyped] = useState<string | null>(null)
  const circle = useRef<HTMLButtonElement>(null)

  const rename = () => {
    if (typed !== null && typed.trim()) act(`${title} changed`, (now) => changeItem(now, { id, title: typed }))
    setTyped(null)
  }
  useLast(rename)
  const toggle = () => {
    act(isDone ? `${title} not done` : `${title} done`, (now) => tickSmallStep(now, { id, done: !isDone }))
    if (isDone) return
    play('tick')
    if (circle.current) burst(circle.current, 8)
  }

  return (
    <li className="flex items-center gap-2 border-b border-line">
      <button ref={circle} type="button" role="checkbox" className="check ml-[-0.5rem] flex-none" aria-checked={isDone} aria-label={title} onKeyDown={onePress} onClick={toggle}>
        <Tick />
      </button>
      <input
        className={`min-w-0 flex-1 rounded-lg py-2 text-xl ${isDone ? 'text-white/76 line-through' : ''}`}
        aria-label={`Name of ${title}`}
        autoComplete="off"
        maxLength={300}
        value={typed ?? title}
        onChange={(event) => setTyped(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || typed === null) return
          event.preventDefault()
          rename()
        }}
        onBlur={rename}
      />
      {!isFirst && (
        <RoundButton label={`${title}, one up`} kind="quiet" onClick={() => act(`${title} moved up`, (now) => moveSmallStep(now, { id, by: -1 }))}>
          <ArrowUp className="size-4.5" />
        </RoundButton>
      )}
      <RoundButton
        label={`Remove ${title}`}
        kind="quiet"
        onClick={() => {
          tell(`${title} removed`, (now) => removeItem(now, { id }))
          onGone()
        }}
      >
        <X className="size-4.5" />
      </RoundButton>
    </li>
  )
}
