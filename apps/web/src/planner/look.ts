import { changeProfile, profileOf, type Change, type World } from '@lifemaxxing/core'
import type { Store } from '@lifemaxxing/data'
import { getLook, setLook, watchLook, type Look } from '../look/look.ts'

const asRow = ({ color, sound, lessMotion }: Look) => ({ color, sound, less_motion: lessMotion })

/**
 * Color, sounds and less motion belong to the owner, so they lie in the profile and are the same on every laptop.
 * This keeps the page and the profile in step. What the laptop remembers is only for the first moment.
 */
export function lookKeeper() {
  /** What the owner picked before the profile was there. That is newer than anything the server knows. */
  let picked: Partial<Look> = {}
  let before = getLook()

  return {
    /** For the first start: a new profile looks like this laptop, an old one gets what was just picked. */
    begin: (world: World): Change[] => changeProfile(world, asRow({ ...getLook(), ...picked })),

    tieTo(store: Store): () => void {
      const show = () => {
        const { rows } = store.read()
        const profile = rows && profileOf(rows)
        if (profile) setLook({ color: profile.color, sound: profile.sound, lessMotion: profile.less_motion })
      }
      const save = () => {
        const look = getLook()
        if (store.read().rows) store.quietly((world) => changeProfile(world, asRow(look)))
        else {
          const names = (Object.keys(look) as (keyof Look)[]).filter((name) => look[name] !== before[name])
          picked = { ...picked, ...Object.fromEntries(names.map((name) => [name, look[name]])) }
        }
        before = look
      }
      const stops = [watchLook(save), store.subscribe(show)]
      return () => stops.forEach((stop) => stop())
    },
  }
}
