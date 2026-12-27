const HAND = ':hover, :focus-within'

/**
 * For the box with the day list, above the cards. A tap on one of them can make the list higher, like the first line of a
 * day. Then the page is scrolled by the same amount, so the next tap doesn't hit something else.
 * The browser can do that by itself (see `overflow-anchor` in the styles), but not when the page is at its very top, and
 * not for a card that tilts under the mouse. So for the cards right below the list it is always done here.
 */
export function keepBelow(box: HTMLElement | null) {
  const page = box?.closest('.page')
  // On a laptop it stands beside the list and never moves. On anything narrower it stands below it.
  const stack = box?.querySelector<HTMLElement>(':scope > .stack')
  if (!box || !page || !stack) return
  const read = () => ({ width: box.offsetWidth, stack: stack.offsetTop, all: box.offsetHeight })
  let before = read()
  const watcher = new ResizeObserver(() => {
    const now = read()
    const isTurned = now.width !== before.width
    const [stackMoved, allGrew] = [now.stack - before.stack, now.all - before.all]
    before = now
    if (isTurned) return
    if (stack.matches(HAND)) page.scrollTop += stackMoved
    else if (allGrew > 0 && page.scrollTop === 0 && box.nextElementSibling?.matches(HAND)) page.scrollTop = allGrew
  })
  watcher.observe(box)
  return () => watcher.disconnect()
}
