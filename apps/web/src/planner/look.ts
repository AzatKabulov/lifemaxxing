import { changeProfile, profileOf, type Change, type World } from '@lifemaxxxing/core'
import type { Store } from '@lifemaxxxing/data'
import { getLook, setLook, watchLook, type Look } from '../look/look.ts'

const asRow = ({ color, sound, lessMotion }: Look) => ({ color, sound, less_motion: lessMotion })

/**
 * Color, sounds and less motion belong to the owner, so they lie in the profile and are the same on every laptop.
 * This keeps the page and the profile in step. What the laptop remembers is only for the first moment.
 */
export function lookKeeper(userId: string) {
  /**
   * What the owner picked and the server doesn't have yet. That is newer than anything the server knows. It lies in the
   * browser, because the page can be reloaded before the rows are there.
   */
  const place = `look-${userId}`
  const picked = () => JSON.parse(localStorage.getItem(place) ?? '{}') as Partial<Look>
  /** What this tab saves. It only forgets that, because another one can still be waiting for its rows. */
  const mine = new Set(Object.keys(picked()))
  let hasBegun = false
  let before = getLook()

  const forgetMine = () => {
    const others = Object.entries(picked()).filter(([name]) => !mine.has(name))
    mine.clear()
    if (others.length > 0) localStorage.setItem(place, JSON.stringify(Object.fromEntries(others)))
    else localStorage.removeItem(place)
  }

  return {
    /** For the first start: a new profile looks like this laptop, an old one gets what was just picked. */
    begin(world: World): Change[] {
      hasBegun = true
      return changeProfile(world, asRow({ ...getLook(), ...picked() }))
    },
    /** For signing out. */
    forget: () => localStorage.removeItem(place),

    tieTo(store: Store): () => void {
      let isShowing = false
      const show = () => {
        const { rows, waiting } = store.read()
        const profile = rows && profileOf(rows)
        if (profile) {
          isShowing = true
          setLook({ color: profile.color, sound: profile.sound, lessMotion: profile.less_motion })
          isShowing = false
        }
        if (mine.size > 0 && hasBegun && waiting === 0) forgetMine()
      }
      const save = () => {
        const look = getLook()
        const names = (Object.keys(look) as (keyof Look)[]).filter((name) => look[name] !== before[name])
        before = look
        // That came from the profile.
        if (isShowing) return
        for (const name of names) mine.add(name)
        localStorage.setItem(place, JSON.stringify({ ...picked(), ...Object.fromEntries(names.map((name) => [name, look[name]])) }))
        if (store.read().rows) store.quietly((world) => changeProfile(world, asRow(look)))
      }
      const stops = [watchLook(save), store.subscribe(show)]
      return () => stops.forEach((stop) => stop())
    },
  }
}
