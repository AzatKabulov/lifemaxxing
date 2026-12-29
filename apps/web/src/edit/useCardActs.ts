import { moveCard, resetCards, showCard, sizeCard, type CardKey, type CardRow, type World } from '@lifemaxxxing/core'
import { drawnCards } from '../cards/CardGrid.tsx'
import { cardName } from '../cards/icons.ts'
import { play } from '../look/sounds.ts'
import { useAct } from '../planner/useAct.ts'

/** "Habits moved to 3 of 12", with the place it has afterwards. */
const movedWords = (key: CardKey) => (_before: World, { rows }: World) => {
  const cards = drawnCards(rows)
  return `${cardName(key)} moved to ${cards.findIndex((card) => card.key === key) + 1} of ${cards.length}`
}

/** What the owner can do with a card. All of it is said, with Undo. */
export function useCardActs() {
  const { tell } = useAct()
  return {
    show: (key: CardKey, visible: boolean) => {
      tell(`${cardName(key)} ${visible ? 'shown again' : 'hidden'}`, (now) => showCard(now, { key, visible }))
      play('click')
    },
    size: (key: CardKey, size: CardRow['size']) => tell(`${cardName(key)} changed to ${size}`, (now) => sizeCard(now, { key, size })),
    move: (key: CardKey, before: CardKey | null) => tell(movedWords(key), (now) => moveCard(now, { key, before })),
    /** One place up or down, seen from the newest order. */
    step: (key: CardKey, by: 1 | -1) =>
      tell(movedWords(key), (now) => {
        const keys = drawnCards(now.rows).map((card) => card.key)
        const at = keys.indexOf(key) + by
        if (at < 0 || at >= keys.length) return []
        return moveCard(now, { key, before: (by < 0 ? keys[at] : keys[at + 1]) ?? null })
      }),
    reset: () => tell('Back to the start order', (now) => resetCards(now, {})),
  }
}

export type CardActs = ReturnType<typeof useCardActs>
