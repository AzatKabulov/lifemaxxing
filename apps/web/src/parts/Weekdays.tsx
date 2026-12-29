import { weekdayName, type Weekday } from '@lifemaxxxing/core'

interface WeekdaysProps {
  start: Weekday
  picked: readonly Weekday[]
  onChange: (days: Weekday[]) => void
}

/** The seven days, from the first day of the owner's week on. One always stays. */
export function Weekdays({ start, picked, onChange }: WeekdaysProps) {
  const days = Array.from({ length: 7 }, (_, i) => (((start - 1 + i) % 7) + 1) as Weekday)
  const toggle = (day: Weekday) => {
    const next = picked.includes(day) ? picked.filter((one) => one !== day) : [...picked, day]
    if (next.length > 0) onChange(next)
  }
  return (
    <div role="group" aria-label="Which days" className="weekday-pills">
      {days.map((day) => (
        <button key={day} type="button" className="pill" aria-pressed={picked.includes(day)} aria-label={weekdayName(day)} onClick={() => toggle(day)}>
          {weekdayName(day).slice(0, 3)}
        </button>
      ))}
    </div>
  )
}
