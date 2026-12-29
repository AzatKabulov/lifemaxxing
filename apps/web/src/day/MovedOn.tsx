import { movedOnFrom, type Day, type World } from '@lifemaxxxing/core'

/** Says below the list what a check-in has taken off it. The score of the day still counts it. */
export function MovedOn({ world, day }: { world: World; day: Day }) {
  const { moved, dropped } = movedOnFrom(world.rows, day)
  const words = [moved > 0 && `${moved} moved on`, dropped > 0 && `${dropped} dropped`].filter(Boolean).join(', ')
  return words && <p className="mt-2 text-base text-soft">{words}</p>
}
