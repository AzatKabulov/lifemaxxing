import { useId, type ReactNode } from 'react'

interface CardProps {
  title?: ReactNode
  /** The name of a card without a title, for screen readers. */
  label?: string
  icon?: ReactNode
  /** Stands at the right end of the title: a chip or a button. */
  aside?: ReactNode
  children?: ReactNode
  className?: string
}

/** Glass. It leans towards the mouse, see look/tilt.ts. */
export function Card({ title, label, icon, aside, children, className = '' }: CardProps) {
  const heading = useId()
  return (
    <section className={`card ${className}`} data-tilt="" aria-labelledby={title || label ? heading : undefined}>
      <div className="card-light" aria-hidden="true">
        <i />
      </div>
      {label && (
        <h2 id={heading} className="sr-only">
          {label}
        </h2>
      )}
      {title && (
        <header className="card-head">
          {icon}
          <h2 id={heading}>{title}</h2>
          {aside && <div className="ml-auto flex items-center gap-2">{aside}</div>}
        </header>
      )}
      {children}
    </section>
  )
}
