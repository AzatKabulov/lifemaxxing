import { Link } from '@tanstack/react-router'
import { Logo } from '../parts/Logo.tsx'
import { usePicked } from '../parts/usePicked.ts'
import { MENU } from './pages.ts'

/** The white pill is a second copy of the menu, clipped to a shape that slides to the picked page. */
export function Menu({ path }: { path: string }) {
  const { list, shape } = usePicked<HTMLDivElement>(path)
  const at = MENU.findIndex((page) => page.path === path)
  return (
    <aside className="menu">
      <div className="menu-logo">
        <Logo />
      </div>
      <nav aria-label="Pages">
        <div ref={list} className="menu-list">
          {at >= 0 && <i key={path} className="menu-glow" style={{ translate: `0 calc(${at} * 4.375rem)` }} aria-hidden="true" />}
          {MENU.map(({ path: to, name, icon: Icon }) => (
            <Link key={to} to={to} data-key={to} className="menu-item relative" activeOptions={{ exact: true, includeSearch: false }}>
              <span>
                <Icon className="size-[1.375rem]" />
              </span>
              {name}
            </Link>
          ))}
          <div ref={shape} className="picked menu-list menu-picked" aria-hidden="true">
            {MENU.map(({ path: to, name, icon: Icon }) => (
              <div key={to} className="menu-item">
                <span>
                  <Icon className="size-[1.375rem]" />
                </span>
                {name}
              </div>
            ))}
          </div>
        </div>
      </nav>
    </aside>
  )
}
