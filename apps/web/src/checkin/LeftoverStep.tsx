import { addDays, weekdayName, weekdayOf, type CheckIn, type Day } from '@lifemaxxxing/core'
import { Button } from '../parts/Button.tsx'
import type { Answer, Leftovers } from './useLeftovers.ts'

const dayName = (from: Day, day: Day): string => {
  if (from === day) return 'Today'
  return from === addDays(day, -1) ? 'Yesterday' : weekdayName(weekdayOf(from))
}

/** From here on one click for all of them is worth its place. */
const MANY = 3

interface LeftoverStepProps extends Leftovers {
  which: CheckIn
  day: Day
}

/** What was not done. Each line goes to the next day, to later, or away, and nothing is lost by leaving it. */
export function LeftoverStep({ lines, place, which, day }: LeftoverStepProps) {
  const next = which === 'morning' ? 'Today' : 'Tomorrow'
  const answers: [Answer, string][] = [
    ['day', next],
    ['later', 'Later'],
    ['drop', 'Drop'],
  ]
  const isAll = lines.every(({ answer }) => answer === 'day')
  if (lines.length === 0) return <p className="text-xl text-soft">All of it has its place now.</p>
  return (
    <>
      {lines.length >= MANY && (
        <Button className="mb-3" aria-pressed={isAll} onClick={() => place(lines, isAll ? null : 'day')}>
          All to {next.toLowerCase()}
        </Button>
      )}
      <ul className="leftovers">
        {lines.map((line) => (
          <li key={line.item.id} data-answered={line.answer ? '' : undefined}>
            <span>
              {line.item.title}
              <small>{dayName(line.from, day)}</small>
            </span>
            <div role="group" aria-label={line.item.title}>
              {answers.map(([answer, name]) => (
                <button
                  key={answer}
                  type="button"
                  className="pill"
                  aria-pressed={line.answer === answer}
                  onClick={() => place([line], line.answer === answer ? null : answer)}
                >
                  {name}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-5 text-lg text-soft">“Later” puts it with your quick tasks. What you leave here stays where it is.</p>
    </>
  )
}
