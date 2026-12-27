import type { Item } from '@lifemaxxing/core'
import { Button } from '../parts/Button.tsx'
import { Sheet } from '../parts/Layer.tsx'
import { Pills } from '../parts/Pills.tsx'

const NONE = { key: 'none', name: 'Just focus' }

interface TaskSheetProps {
  open: boolean
  tasks: readonly Item[]
  value: string | null
  onChange: (id: string | null) => void
  onClose: () => void
}

/** What the next round is for. */
export function TaskSheet({ open, tasks, value, onChange, onClose }: TaskSheetProps) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="What is it for?"
      actions={
        <Button kind="strong" className="ml-auto" onClick={onClose}>
          OK
        </Button>
      }
    >
      <Pills
        label="What is it for?"
        options={[NONE, ...tasks.map(({ id, title }) => ({ key: id, name: title }))]}
        value={value ?? NONE.key}
        onChange={(key) => onChange(key === NONE.key ? null : key)}
      />
    </Sheet>
  )
}
