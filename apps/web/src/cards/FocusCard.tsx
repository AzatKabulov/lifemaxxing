import {
  amountOn,
  focusTasks,
  NOT_YET,
  presetsOf,
  presetWords,
  roundsOn,
  timeLeft,
  todayOf,
  USUAL_FOCUS,
  usualPreset,
  type FocusSession,
  type RoundNow,
  type World,
} from '@lifemaxxing/core'
import { ChevronDown, Timer } from 'lucide-react'
import { useRef, useState, type MouseEvent } from 'react'
import { FocusRing } from '../focus/FocusRing.tsx'
import { NEW_PRESET, PresetSheet } from '../focus/PresetSheet.tsx'
import { TaskSheet } from '../focus/TaskSheet.tsx'
import { useFocusActs } from '../focus/useFocusActs.ts'
import { useRound } from '../focus/useRound.ts'
import { endWords, taskOf } from '../focus/words.ts'
import { Button, onePress } from '../parts/Button.tsx'
import { Card } from '../parts/Card.tsx'
import { Chip } from '../parts/Chip.tsx'
import { Digits } from '../parts/Digits.tsx'
import { Pills } from '../parts/Pills.tsx'
import type { CardProps } from './card.ts'

const TITLE = { title: 'Focus timer', icon: <Timer className="size-6" /> }
const MINUTE = 60_000

/** Rounds of work with a break after each. It only runs today, other days show what there was. */
export function FocusCard({ world, day, today }: CardProps) {
  if (day === today) return <Rounds world={world} />
  const minutes = amountOn(world.rows, 'focus_min', day) ?? 0
  return (
    <Card {...TITLE}>
      {minutes > 0 ? (
        <div className="focus-minutes">
          <Digits value={String(minutes)} size={0.6} label={`${minutes} minutes`} />
          <p>focus {minutes === 1 ? 'minute' : 'minutes'}</p>
        </div>
      ) : (
        <p className="card-hint">{day > today ? NOT_YET : 'No focus minutes on this day.'}</p>
      )}
    </Card>
  )
}

/** The second click of a double click belongs to the first one. */
const isAgain = ({ detail }: MouseEvent) => detail > 1

function Rounds({ world }: { world: World }) {
  const { rows } = world
  const { ring, round, stands } = useRound(world)
  const acts = useFocusActs()
  const main = useRef<HTMLButtonElement>(null)
  /** What was picked here. Undefined: nothing yet, so it goes on like the last round. */
  const [picked, setPicked] = useState<string>()
  const [aim, setAim] = useState<string | null>()
  const [opened, setOpened] = useState<string | null>(null)
  const [isAiming, setAiming] = useState(false)

  const presets = presetsOf(rows)
  const preset = presets.find(({ id }) => id === picked) ?? usualPreset(rows)
  const tasks = focusTasks(world)
  const task = tasks.find(({ id }) => id === (aim === undefined ? round?.item_id : aim))
  const minutes = amountOn(rows, 'focus_min', todayOf(world)) ?? 0

  const isOn = round !== undefined && stands.is !== 'over'
  const title = isOn ? taskOf(rows, round) : task?.title
  const buttons = {
    over: { name: 'Start', act: () => acts.start({ times: preset, item_id: task?.id ?? null }), more: null },
    work: { name: 'Pause', act: acts.pause, more: { name: 'Stop', act: acts.stop } },
    paused: { name: 'Go on', act: acts.goOn, more: { name: 'Stop', act: acts.stop } },
    break: {
      name: 'Next round',
      act: () => acts.start({ times: round, item_id: round?.item_id ?? null }),
      more: { name: 'End break', act: acts.endBreak },
    },
  }[stands.is]
  const shown = isOn
    ? { is: stands.is, part: stands.part, time: timeLeft(stands.left), words: WORDS[stands.is] ?? `round ${roundsOn(rows, todayOf(world)) + 1} today` }
    : { is: 'ready' as const, part: 1, time: timeLeft((preset ?? USUAL_FOCUS).work_min * MINUTE), words: minutes > 0 ? `${minutes} min today` : 'ready' }

  return (
    <>
      <Card
        {...TITLE}
        aside={
          isOn
            ? title && (
                <Chip>
                  <span className="focus-task">{title}</span>
                </Chip>
              )
            : tasks.length > 0 && (
                <button
                  type="button"
                  className="chip focus-for"
                  aria-label={`What is it for? ${title ?? 'Just focus'}`}
                  onKeyDown={onePress}
                  onClick={() => setAiming(true)}
                >
                  <span className="focus-task">{title ?? 'Pick a task'}</span>
                  <ChevronDown className="size-[1.1em]" />
                </button>
              )
        }
      >
        <div className="focus">
          <FocusRing ref={ring} {...shown} />
          <div className="focus-side">
            <div className="focus-words">
              <div className="focus-pick" inert={isOn}>
                <Pills label="Times" options={presets.map((one) => ({ key: one.id, name: presetWords(one) }))} value={preset?.id ?? ''} onChange={setPicked} />
                <div className="focus-own">
                  <button type="button" className="pill pill-add" onKeyDown={onePress} onClick={() => setOpened(NEW_PRESET)}>
                    + Your own
                  </button>
                  {preset && (
                    <button type="button" className="pill" aria-label={`Change ${presetWords(preset)}`} onKeyDown={onePress} onClick={() => setOpened(preset.id)}>
                      Change
                    </button>
                  )}
                </div>
              </div>
              <div className="focus-now" aria-live="polite">
                {isOn && <Now world={world} round={round} is={stands.is} />}
              </div>
            </div>
            <div className="focus-buttons">
              <Button ref={main} kind={stands.is === 'work' ? 'plain' : 'strong'} onClick={(event) => !isAgain(event) && buttons.act()}>
                {buttons.name}
              </Button>
              {buttons.more && (
                <Button
                  onClick={(event) => {
                    if (isAgain(event)) return
                    buttons.more?.act()
                    // This one goes away. The first one stays, so the keys go on there.
                    main.current?.focus({ preventScroll: true })
                  }}
                >
                  {buttons.more.name}
                </Button>
              )}
            </div>
          </div>
        </div>
      </Card>
      <TaskSheet open={isAiming} tasks={tasks} value={task?.id ?? null} onChange={setAim} onClose={() => setAiming(false)} />
      <PresetSheet world={world} id={opened} onAdd={setPicked} onClose={() => setOpened(null)} />
    </>
  )
}

/** What stands under the time. A round that runs says which one it is. */
const WORDS: Partial<Record<RoundNow['is'], string>> = { paused: 'paused', break: 'break' }

/** The end by the clock, and what comes after it. */
function Now({ world, round, is }: { world: World; round: FocusSession; is: RoundNow['is'] }) {
  if (is === 'paused') return <Says big="Paused" small="The rest of it waits for you." />
  const end = endWords({ ...world, now: new Date(round.ends_at) }, is === 'break' ? round.break_min * MINUTE : 0)
  if (is === 'break') return <Says big={`Break until ${end}`} small={`Well done, ${round.work_min} min of focus.`} />
  return <Says big={`Until ${end}`} small={round.break_min > 0 ? `Then a break of ${round.break_min} min.` : 'Without a break.'} />
}

const Says = ({ big, small }: { big: string; small: string }) => (
  <>
    <b>{big}</b>
    <p>{small}</p>
  </>
)
