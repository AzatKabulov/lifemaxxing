import type { Item } from '@lifemaxxing/core'
import { Timer } from 'lucide-react'
import { Button } from '../parts/Button.tsx'
import { useFocusActs } from './useFocusActs.ts'

interface FocusButtonProps {
  item: Pick<Item, 'id' | 'status'> | undefined
  /** Called right before the round starts, to close the sheet around it. */
  onStart?: () => void
}

/** Starts a round for a task, with the usual times. For the sheet of a line, and for the page Tasks. */
export function FocusButton({ item, onStart }: FocusButtonProps) {
  const { start } = useFocusActs()
  if (item?.status !== 'open') return null
  return (
    <Button
      onClick={({ detail }) => {
        if (detail > 1) return
        onStart?.()
        start({ item_id: item.id, says: true })
      }}
    >
      <Timer className="size-5" /> Focus
    </Button>
  )
}
