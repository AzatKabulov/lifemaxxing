import { changeSettings, quoteOf, QUOTES, quotesFrom, settingsOf, type World } from '@lifemaxxing/core'
import { Quote, RefreshCw, SlidersHorizontal } from 'lucide-react'
import { useId, useState } from 'react'
import { Button, RoundButton } from '../parts/Button.tsx'
import { Card } from '../parts/Card.tsx'
import { LongField } from '../parts/Field.tsx'
import { Sheet } from '../parts/Layer.tsx'
import { useDraft } from '../parts/useDraft.ts'
import { useAct } from '../planner/useAct.ts'
import type { CardProps } from './card.ts'

/** One line for the day. It stays the same all day, unless the owner asks for another one. */
export function QuoteCard({ world, day }: CardProps) {
  const [isOpen, setOpen] = useState(false)
  const [asked, setAsked] = useState({ day, turn: 0 })
  const turn = asked.day === day ? asked.turn : 0
  const { list } = settingsOf(world.rows, 'quote')
  const quote = quoteOf(day, list, turn)
  return (
    <>
      <Card
        className="quote-card"
        title="Quote"
        icon={<Quote className="size-6" />}
        aside={
          <>
            <RoundButton label="Another quote" className="card-button" onClick={() => setAsked({ day, turn: turn + 1 })}>
              <RefreshCw className="size-4.5" />
            </RoundButton>
            <RoundButton label="Your quotes" className="card-button" onClick={() => setOpen(true)}>
              <SlidersHorizontal className="size-4.5" />
            </RoundButton>
          </>
        }
      >
        <div className="quote" aria-live="polite">
          <p key={quote}>{quote}</p>
        </div>
      </Card>
      <QuoteSheet world={world} open={isOpen} onClose={() => setOpen(false)} />
    </>
  )
}

/** The whole list in one field. */
function QuoteSheet({ world, open, onClose }: { world: World; open: boolean; onClose: () => void }) {
  const { act, tell } = useAct()
  const form = useId()
  const list = settingsOf(world.rows, 'quote').list ?? QUOTES
  const { fields, setFields, close, onSubmit } = useDraft<{ text: string }>({
    id: open ? 'quote' : null,
    isThere: open,
    onClose,
    save: ({ text }, says) =>
      (says ? tell : act)('Your quotes are changed', (now) => changeSettings(now, { key: 'quote', settings: { list: quotesFrom(text) } })),
  })
  const { text = list.join('\n') }: Partial<{ text: string }> = fields
  return (
    <Sheet
      open={open}
      onClose={close}
      title="Your quotes"
      actions={
        <Button kind="strong" type="submit" form={form} className="ml-auto">
          OK
        </Button>
      }
    >
      <form id={form} onSubmit={onSubmit}>
        <LongField
          label="One quote in each line"
          className="quote-list"
          rows={12}
          value={text}
          onChange={(event) => setFields({ text: event.target.value })}
        />
        <p className="mt-3 text-lg text-soft">Leave it empty, and the first ten come back.</p>
      </form>
    </Sheet>
  )
}
