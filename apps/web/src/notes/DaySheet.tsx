import { profileOf, todayOf, type Day, type World } from '@lifemaxxing/core'
import { Link } from '@tanstack/react-router'
import { useId } from 'react'
import { WeekStrip } from '../day/WeekStrip.tsx'
import { Button } from '../parts/Button.tsx'
import { Dialog } from '../parts/Layer.tsx'
import { useDraft } from '../parts/useDraft.ts'

interface DaySheetProps {
  world: World
  /** The note, or null while this is closed. */
  id: string | null
  day: Day | null
  onSave: (day: Day | null) => void
  onClose: () => void
}

/** Which day a note belongs to. Then it also stands on that day on Today. */
export function DaySheet({ world, id, day, onSave, onClose }: DaySheetProps) {
  const form = useId()
  const { fields, setFields, close, drop, onSubmit } = useDraft<{ day: Day | null }>({
    id,
    isThere: id !== null,
    onClose,
    save: (fields) => onSave(fields.day),
  })
  const picked = fields.day === undefined ? day : fields.day
  return (
    <Dialog
      open={id !== null}
      onClose={close}
      title="Link to a day"
      actions={
        <>
          <Button
            disabled={picked === null}
            onClick={() => {
              if (day !== null) onSave(null)
              drop()
            }}
          >
            No day
          </Button>
          {day !== null && picked === day && (
            <Link to="/" search={day === todayOf(world) ? {} : { day }} className="button button-quiet" onClick={drop}>
              Go to that day
            </Link>
          )}
          <Button kind="strong" type="submit" form={form} className="ml-auto">
            OK
          </Button>
        </>
      }
    >
      <form id={form} className="grid gap-4" onSubmit={onSubmit}>
        <p className="text-lg text-soft">Then you also find it on that day on Today.</p>
        <WeekStrip
          label="Day"
          day={picked}
          today={todayOf(world)}
          weekStart={profileOf(world.rows)?.week_start}
          onPick={(day) => setFields({ day })}
        />
      </form>
    </Dialog>
  )
}
