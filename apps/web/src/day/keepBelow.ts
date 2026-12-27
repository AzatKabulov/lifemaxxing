const HAND = ':hover, :focus-within'

/**
 * For the box with the day list, above the cards. A tap on one of them can make the list higher, like the first line of a
 * day. Then the page is scrolled by the same amount, so the next tap doesn't hit something else.
 * The browser can do that by itself (see `overflow-anchor` in the styles), but not when the page is at its very top, and
 * not for a card that tilts under the mouse. So for the cards right below the list it is always done here.
 * A busy computer draws late, and the next click can come before the next picture. So a new line counts at once.
 */
export function keepBelow(box: HTMLElement | null) {
  const page = box?.closest('.page')
  // On a laptop it stands beside the list and never moves. On anything narrower it stands below it.
  const stack = box?.querySelector<HTMLElement>(':scope > .stack')
  if (!box || !page || !stack) return
  const read = () => ({ width: box.offsetWidth, stack: stack.offsetTop, all: box.offsetHeight })
  let before = read()
  const follow = () => {
    const now = read()
    const isTurned = now.width !== before.width
    const [stackMoved, allGrew] = [now.stack - before.stack, now.all - before.all]
    before = now
    if (isTurned) return
    if (stack.matches(HAND)) page.scrollTop += stackMoved
    else if (allGrew > 0 && page.scrollTop === 0 && box.nextElementSibling?.matches(HAND)) page.scrollTop = allGrew
  }
  // Tells of new and removed lines right after the click, and of everything else that changes a height with the next picture.
  const lines = new MutationObserver(follow)
  const sizes = new ResizeObserver(follow)
  lines.observe(box, { childList: true, subtree: true })
  sizes.observe(box)
  return () => {
    lines.disconnect()
    sizes.disconnect()
  }
}
