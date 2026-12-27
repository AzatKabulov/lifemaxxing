import type { ReactNode } from 'react'
import { FindButton } from '../find/Find.tsx'
import { NotSaved } from '../planner/NotSaved.tsx'

interface PageHeadProps {
  /** The small line above the title. */
  small?: ReactNode
  title: ReactNode
  /** Stands right behind the title. */
  beside?: ReactNode
  /** Stands at the right end. */
  children?: ReactNode
}

export function PageHead({ small, title, beside, children }: PageHeadProps) {
  return (
    <header className="page-head flex min-h-24 flex-wrap items-center gap-x-9 gap-y-3">
      <div className="relative w-full sm:w-auto">
        {small && <p className="text-xl text-soft">{small}</p>}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <h1 className="text-[2.125rem] sm:text-[2.875rem] leading-[1.15] font-light tracking-[-0.0375rem]">{title}</h1>
          {beside}
        </div>
        {/* Stands in free space, so nothing jumps when it comes and goes. */}
        <div className="absolute top-0 right-0 sm:right-auto sm:left-full sm:ml-5">
          <NotSaved />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-7 gap-y-3 sm:ml-auto">
        <FindButton />
        {children}
      </div>
    </header>
  )
}
