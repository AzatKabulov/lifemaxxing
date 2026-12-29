import { COLORS, formatLength, sleepWord } from '@lifemaxxxing/core'
import { ArrowUp, BookOpen, Check, Moon, Pill, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { burst } from '../look/effects.ts'
import { play } from '../look/sounds.ts'
import { Bar, Steps } from '../parts/Bars.tsx'
import { Button, RoundButton } from '../parts/Button.tsx'
import { Card } from '../parts/Card.tsx'
import { CheckLine } from '../parts/CheckLine.tsx'
import { CheckList, type Checkable } from '../parts/CheckList.tsx'
import { Chip } from '../parts/Chip.tsx'
import { Counter } from '../parts/Counter.tsx'
import { Dial } from '../parts/Dial.tsx'
import { Digits } from '../parts/Digits.tsx'
import { Field } from '../parts/Field.tsx'
import { Dialog, Sheet } from '../parts/Layer.tsx'
import { say } from '../parts/messages.ts'
import { Pills } from '../parts/Pills.tsx'
import { Rings, ScoreRing } from '../parts/Rings.tsx'
import { Switch } from '../parts/Switch.tsx'
import { ColorPicker } from '../shell/ColorPicker.tsx'
import { PageHead } from '../shell/PageHead.tsx'

const GOAL = { from: 420, to: 540 }
const LINES: Checkable[] = [
  { id: 'a', title: 'Deep work', time: '09:00', note: '90 min', done: false },
  { id: 'b', title: 'Gym', time: '14:00', note: 'flexible, 12:00 to 18:00', done: false },
  { id: 'c', title: 'Read 20 pages', time: 'any', done: false },
  { id: 'd', title: 'Vitamin D, Omega-3', time: '07:30', done: true },
]
const VIEWS = [
  { key: 'one', name: 'The picked color' },
  { key: 'all', name: 'All 7 colors' },
] as const

/** Only for us: every part in every state. Nothing here is saved. */
export function PartsPage() {
  const [view, setView] = useState<'one' | 'all'>(() => (window.location.hash === '#all' ? 'all' : 'one'))
  return (
    <>
      <PageHead small="Only for us" title="Parts">
        <Pills label="What to show" options={VIEWS} value={view} onChange={setView} />
        <ColorPicker />
      </PageHead>
      {view === 'one' ? (
        <Parts />
      ) : (
        COLORS.map(({ key, name }) => (
          <div key={key} data-color={key} className="background mt-6 rounded-card p-6">
            <h2 className="mb-4 text-2xl font-medium">{name}</h2>
            <Parts />
          </div>
        ))
      )}
    </>
  )
}

function Parts() {
  const [presses, setPresses] = useState(0)
  const [preset, setPreset] = useState('25')
  const [pages, setPages] = useState(9)
  const [glasses, setGlasses] = useState(4)
  const [sleep, setSleep] = useState<number | null>(450)
  const [moving, setMoving] = useState<number | null>(null)
  const [lines, setLines] = useState(LINES)
  const [veggies, setVeggies] = useState(false)
  const [on, setOn] = useState(true)
  const [open, setOpen] = useState<'sheet' | 'dialog' | null>(null)
  const [score, setScore] = useState(55)
  const night = moving ?? sleep ?? 0
  const { word, long } = sleepWord(night, GOAL)

  return (
    <div className="cards cards-three">
      <Card title="Buttons" aside={<Chip>{presses} presses</Chip>}>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button onClick={() => setPresses(presses + 1)}>+ glass</Button>
          <Button kind="strong" onClick={() => setPresses(presses + 1)}>
            Start
          </Button>
          <Button kind="white" onClick={() => setPresses(presses + 1)}>
            Save
          </Button>
          <Button kind="quiet" onClick={() => setPresses(presses + 1)}>
            Exact times
          </Button>
          <RoundButton label="Send" kind="white" onClick={() => setPresses(presses + 1)}>
            <ArrowUp className="size-5" />
          </RoundButton>
          <RoundButton label="Remove" onClick={() => setPresses(presses + 1)}>
            <Trash2 className="size-5" />
          </RoundButton>
          <Button disabled>Not now</Button>
        </div>
      </Card>

      <Card title="Pills and chips" aside={<Chip tone="warm">Best run 21</Chip>}>
        <div className="mt-4">
          <Pills
            label="Timer"
            options={[
              { key: '25', name: 'Classic 25/5' },
              { key: '50', name: 'Deep 50/10' },
              { key: '90', name: 'Long 90/20' },
              { key: '10', name: 'Quick 10/2' },
            ]}
            value={preset}
            onChange={setPreset}
          />
        </div>
      </Card>

      <Card title="Messages and layers">
        <div className="mt-4 flex flex-wrap gap-3">
          <Button onClick={() => say('Gym moved to 18:00', () => say('Back at 14:00'))}>Message with Undo</Button>
          <Button onClick={() => setOpen('sheet')}>Side sheet</Button>
          <Button onClick={() => setOpen('dialog')}>Dialog</Button>
          <Button
            onClick={(event) => {
              play('done')
              burst(event.currentTarget)
            }}
          >
            Celebrate
          </Button>
        </div>
      </Card>

      <Card title="Sleep" icon={<Moon className="size-7" fill="currentColor" />} aside={<Chip>{long ? 'Long night' : word}</Chip>}>
        <div className="mt-2">
          <Dial label="Sleep" minutes={sleep} goal={GOAL} onMove={setMoving} onChange={(next) => [setSleep(next), setMoving(null)]} />
        </div>
        <div className="mt-3.5 flex justify-between text-lg text-soft">
          <span>{formatLength(night)}</span>
          <button type="button" className="cursor-pointer underline underline-offset-4" onClick={() => setSleep(sleep === null ? 450 : null)}>
            {sleep === null ? 'Log it' : 'Not logged'}
          </button>
        </div>
      </Card>

      <Card title="Dot numbers">
        <div className="mt-5 flex flex-wrap items-end gap-8">
          <Digits value={String(glasses)} label={`${glasses} glasses`} />
          <Digits value="12" size={0.9} />
          <Digits value="6:89" size={0.6} />
          <Digits value="17:30" size={0.32} />
        </div>
        <div className="mt-6">
          <Steps parts={[1, 2, 3, 4, 5, 6].map((n) => ({ key: String(n), value: glasses >= n ? 1 : 0 }))} />
        </div>
        <div className="mt-5 flex gap-3">
          <Button onClick={() => [setGlasses((glasses + 1) % 10), play('pour')]}>+ glass</Button>
          <Button onClick={() => setGlasses((glasses + 9) % 10)}>Undo</Button>
        </div>
      </Card>

      <Card title="Reading" icon={<BookOpen className="size-7" />}>
        <div className="mt-5">
          <Counter label="pages" value={pages} onStep={(change) => setPages((now) => now + change)}>
            pages today
          </Counter>
        </div>
        <div className="mt-6">
          <Bar label="Pages" value={pages / 20} tone="white" />
        </div>
        <p className="mt-3 text-lg text-soft">Goal 20 pages, hold + to speed up</p>
      </Card>

      <Card title="Check lines">
        <CheckList
          lines={lines}
          onToggle={(id, done) => setLines((now) => now.map((line) => (line.id === id ? { ...line, done } : line)))}
          onOpen={() => setOpen('sheet')}
          empty="All done for today."
        />
      </Card>

      <Card title="Rings">
        <div className="mt-4 flex items-center gap-8">
          <Rings
            rings={[
              { key: 'plan', value: lines.filter((line) => line.done).length / lines.length, color: '#fff' },
              { key: 'water', value: glasses / 6, color: 'var(--r2)' },
              { key: 'habits', value: pages / 20, color: 'var(--r3)' },
            ]}
          />
          <div className="grid justify-items-center gap-4">
            <ScoreRing score={score} />
            <Button onClick={() => setScore((score + 15) % 101)}>Score</Button>
            <ScoreRing score={null} />
          </div>
        </div>
      </Card>

      <Card title="Fields and switches" icon={<Pill className="size-7" />}>
        <Field className="mt-4" label="Name" placeholder="Vitamin D" help="What is written on the bottle" />
        <Field className="mt-3" label="Time" defaultValue="25:00" problem="That is not a time. Try 7:30" />
        <Switch label="Sounds" on={on} onChange={setOn} />
        <CheckLine title="Veggies with lunch" done={veggies} onToggle={setVeggies} icon={<Check className="mr-2 inline size-5" />} />
        <div className="mt-4">
          <Steps
            tone="warm"
            parts={[
              { key: '1', value: 1, name: '1d' },
              { key: '3', value: 1, name: '3d' },
              { key: '7', value: 1, name: '7d' },
              { key: '14', value: 0.71, name: '14d' },
              { key: '30', value: 0, name: '30d' },
            ]}
          />
        </div>
      </Card>

      <Sheet
        open={open === 'sheet'}
        onClose={() => setOpen(null)}
        title="Gym"
        actions={
          <>
            <Button kind="strong" onClick={() => setOpen(null)}>
              Save
            </Button>
            <Button onClick={() => [setOpen(null), say('Gym removed', () => say('Gym is back'))]}>Remove</Button>
          </>
        }
      >
        <LayerContent>
          <Field label="What" defaultValue="Gym" />
          <Field label="When" defaultValue="14:00" />
          <Button onClick={() => setOpen('dialog')}>Open a dialog</Button>
        </LayerContent>
      </Sheet>
      <Dialog
        open={open === 'dialog'}
        onClose={() => setOpen(null)}
        title="How did you sleep?"
        actions={
          <Button kind="strong" onClick={() => setOpen(null)}>
            Next
          </Button>
        }
      >
        <LayerContent>
          <p className="text-xl leading-8 text-soft">One question at a time. Every step can be skipped.</p>
          <Pills
            label="Energy"
            options={[
              { key: '10', name: 'Low' },
              { key: '25', name: 'Okay' },
              { key: '50', name: 'High' },
            ]}
            value={preset}
            onChange={setPreset}
          />
        </LayerContent>
      </Dialog>
    </div>
  )
}

const LayerContent = ({ children }: { children: ReactNode }) => <div className="grid gap-4">{children}</div>
