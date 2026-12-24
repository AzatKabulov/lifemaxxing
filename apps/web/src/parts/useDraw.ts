import { useEffect, useRef } from 'react'

let watcher: IntersectionObserver | null = null

/** Rings and bars draw themselves the first time they are seen: parts.css waits for `data-seen`. */
export function useDraw<Part extends Element>() {
  const part = useRef<Part>(null)
  useEffect(() => {
    const element = part.current
    if (!element) return
    watcher ??= new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) {
          if (!isIntersecting) continue
          target.setAttribute('data-seen', '')
          watcher?.unobserve(target)
        }
      },
      { threshold: 0.25 },
    )
    const shared = watcher
    shared.observe(element)
    return () => shared.unobserve(element)
  }, [])
  return { ref: part, 'data-draw': '' }
}
