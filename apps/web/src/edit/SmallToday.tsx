import type { CardKey, Tables } from '@lifemaxxing/core'
import { AnimatePresence, motion } from 'motion/react'
import { CircleDot, ListChecks, MessageSquareText, type LucideIcon } from 'lucide-react'
import { gridNow, placed } from '../cards/CardGrid.tsx'
import { CARD_ICONS, cardName } from '../cards/icons.ts'
import { useLessMotion } from '../look/look.ts'
import { FADE, SPRING } from '../look/timing.ts'

/** These always stand on top of Today. */
function Fixed({ icon: Icon, name }: { icon: LucideIcon; name: string }) {
  return (
    <div className="small-box" data-fixed="">
      <Icon />
      <span>{name}</span>
    </div>
  )
}

/** Today as a few pale boxes, in exactly the rows that the real page has. They slide as soon as something changes. */
export function SmallToday({ rows, held }: { rows: Tables; held: CardKey | undefined }) {
  const less = useLessMotion()
  return (
    <div className="small-today">
      <div className="small-cards cards-today">
        <Fixed icon={ListChecks} name="Day list" />
        <div className="stack">
          <Fixed icon={MessageSquareText} name="Tell me your day" />
          <Fixed icon={CircleDot} name="Rings" />
        </div>
      </div>
      <div className="small-cards card-grid">
        <AnimatePresence initial={false} mode="popLayout">
          {gridNow(rows).map(({ key, ...place }) => {
            const Icon = CARD_ICONS[key]
            return (
              <motion.div
                key={key}
                layout={!less}
                className="small-box card-place"
                data-small={key}
                data-lit={key === held || undefined}
                style={{ ...placed(place), borderRadius: 14 }}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: FADE }}
                exit={{ opacity: 0, transition: FADE }}
                transition={{ layout: SPRING.snap }}
              >
                <motion.span layout={less ? false : 'position'} transition={{ layout: SPRING.snap }}>
                  <Icon />
                  {cardName(key)}
                </motion.span>
              </motion.div>
            )
          })}
        </AnimatePresence>
      </div>
    </div>
  )
}
