/**
 * For a box above the cards. A tap on one of them can make it higher, like the first line of a day. Then the page is
 * scrolled by the same amount, so the next tap doesn't hit something else. The browser does that by itself (see
 * `overflow-anchor` in the styles), but not when the page is at its very top.
 */
export function keepBelow(box: HTMLElement | null) {
  const page = box?.closest('.page')
  if (!box || !page) return
  let { offsetWidth: width, offsetHeight: height } = box
  const watcher = new ResizeObserver(() => {
    const more = box.offsetWidth === width ? box.offsetHeight - height : 0
    width = box.offsetWidth
    height = box.offsetHeight
    if (more > 0 && page.scrollTop === 0 && box.nextElementSibling?.matches(':hover, :focus-within')) page.scrollTop = more
  })
  watcher.observe(box)
  return () => watcher.disconnect()
}
