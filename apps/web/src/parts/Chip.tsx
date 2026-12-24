import type { ReactNode } from 'react'

export function Chip({ tone, children }: { tone?: 'warm'; children: ReactNode }) {
  return (
    <span className="chip" data-tone={tone}>
      {children}
    </span>
  )
}
