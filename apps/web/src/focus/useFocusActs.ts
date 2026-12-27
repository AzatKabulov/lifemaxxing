import {
  currentRound,
  goOnFocus,
  minutesDone,
  pauseFocus,
  roundAt,
  startFocus,
  stopFocus,
  USUAL_FOCUS,
  type FocusTimes,
  type World,
} from '@lifemaxxing/core'
import { play } from '../look/sounds.ts'
import { useAct } from '../planner/useAct.ts'
import { nextPreset } from './picked.ts'
import { endWords, minutesWords, taskOf } from './words.ts'

/** "Deep work: focus until 14:25" */
function startWords(_: World, after: World): string {
  const round = currentRound(after)
  if (!round) return 'Focus started'
  const title = taskOf(after.rows, round)
  const until = `until ${endWords(after, roundAt(round, after.now).left)}`
  return title ? `${title}: focus ${until}` : `Focus ${until}`
}

/** "Deep work: 12 focus minutes" */
function stopWords(before: World): string {
  const round = currentRound(before)
  if (!round || roundAt(round, before.now).is === 'break') return 'Break ended'
  const minutes = minutesDone(round, before.now)
  const title = taskOf(before.rows, round)
  if (minutes < 1) return 'Focus stopped, nothing counted'
  return title ? `${title}: ${minutesWords(minutes)}` : minutesWords(minutes)
}

/** Everything that can be done with a round. Undo takes each of it back. */
export function useFocusActs() {
  const { act, tell } = useAct()
  return {
    /** Without times it takes the ones that are picked on the card. `says` is for a start from somewhere else, where the ring can't be seen. */
    start: ({ times, item_id, says = false }: { times?: FocusTimes | undefined; item_id: string | null; says?: boolean }) => {
      const step = (says ? tell : act)(startWords, (world) => {
        const { work_min, break_min } = times ?? nextPreset(world.rows) ?? USUAL_FOCUS
        return startFocus(world, { work_min, break_min, item_id })
      })
      if (step) play('tick')
    },
    pause: () => act('Focus paused', pauseFocus),
    goOn: () => act('Focus goes on', goOnFocus),
    stop: () => tell(stopWords, stopFocus),
    endBreak: () => act('Break ended', stopFocus),
  }
}
