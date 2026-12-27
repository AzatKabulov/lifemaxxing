import { rootRouteId, useRouter, useRouterState } from '@tanstack/react-router'
import { AnimatePresence, motion, PresenceContext } from 'motion/react'
import { Suspense, useEffect, useRef, type ComponentType } from 'react'
import { prepareSound } from '../look/sounds.ts'
import { startTilt } from '../look/tilt.ts'
import { LEAVE } from '../look/timing.ts'
import { Find } from '../find/Find.tsx'
import { setGround } from '../parts/Layer.tsx'
import { Messages } from '../parts/Messages.tsx'
import { Menu } from './Menu.tsx'
import { LostPage } from '../pages/LostPage.tsx'
import { Problem } from './Problem.tsx'

const BUILDING = 650

let opened = false

/** One page. It builds up from the top, and it can be used from its first frame. */
function Page({ page: Content }: { page: ComponentType }) {
  const main = useRef<HTMLElement>(null)

  useEffect(() => {
    const element = main.current
    if (!element) return
    const timer = setTimeout(() => element.removeAttribute('data-building'), BUILDING)
    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    // Keys like Page Down and a screen reader continue in the new page. After opening the site they start at the menu.
    if (opened) main.current?.focus({ preventScroll: true })
    opened = true
  }, [])

  return (
    <motion.main ref={main} className="page" tabIndex={-1} data-building="" exit={{ opacity: 0, transition: LEAVE }}>
      {/* Only the page itself leaves. Moving parts inside it would hold it back, and one that comes late would do so forever. */}
      <PresenceContext value={null}>
        <Problem>
          <Suspense>
            <Content />
          </Suspense>
        </Problem>
      </PresenceContext>
    </motion.main>
  )
}

/** The menu on the left and the page next to it. */
export function Shell() {
  const router = useRouter()
  const path = useRouterState({ select: (state) => state.location.pathname })
  useEffect(startTilt, [])
  useEffect(prepareSound, [])

  const page = useRouterState({
    select: (state) => {
      const id = state.matches.at(-1)?.routeId
      if (!id) return null
      const content = id === rootRouteId ? LostPage : router.routesById[id].options.component
      return content ? { id, content: content as ComponentType } : null
    },
    structuralSharing: false,
  })
  return (
    <>
      <div ref={setGround} className="shell">
        <Menu path={path} />
        <div className="relative">
          {/* The old page fades on top of the new one and ignores the mouse, so nothing waits for it. */}
          <AnimatePresence initial={false}>
            {page && <Page key={page.id} page={page.content} />}
          </AnimatePresence>
        </div>
      </div>
      <Find path={path} />
      <Messages />
    </>
  )
}
