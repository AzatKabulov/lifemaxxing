import type { JsonObject } from '@lifemaxxing/core'
import type { CSSProperties, ReactNode } from 'react'

export const PILL_SHAPES = [
  { key: 'tablet', name: 'Tablet' },
  { key: 'capsule', name: 'Capsule' },
  { key: 'softgel', name: 'Softgel' },
  { key: 'powder', name: 'Powder' },
] as const
export const PILL_COLORS = [
  { key: 'white', name: 'White', value: '#eef1f4' },
  { key: 'yellow', name: 'Yellow', value: '#f4c430' },
  { key: 'orange', name: 'Orange', value: '#ee7f2d' },
  { key: 'pink', name: 'Pink', value: '#ee7ba6' },
  { key: 'green', name: 'Green', value: '#4fae62' },
  { key: 'blue', name: 'Blue', value: '#4487e6' },
] as const

export type PillShape = (typeof PILL_SHAPES)[number]['key']
export type PillColor = (typeof PILL_COLORS)[number]['key']
export type PillLook = { shape: PillShape; color: PillColor }

/** What was saved, and a white capsule for everything that isn't known. */
export const pillLookOf = (look: JsonObject): PillLook => ({
  shape: PILL_SHAPES.find(({ key }) => key === look.shape)?.key ?? 'capsule',
  color: PILL_COLORS.find(({ key }) => key === look.color)?.key ?? 'white',
})

/** A capsule and a softgel lie a bit tilted, as if somebody had just put them down. */
const TILTED = 'rotate(-38 16 16)'

const DRAWN: Record<PillShape, ReactNode> = {
  tablet: (
    <>
      <circle className="pill-side" cx="16" cy="17.4" r="11.2" />
      <circle className="pill-body" cx="16" cy="15" r="11.2" />
      <circle className="pill-shade" cx="16" cy="15" r="8.3" />
      <circle className="pill-body" cx="16" cy="15.5" r="8" />
      <path className="pill-cut" d="M10.4 18.4 21.6 11.6" />
      <path className="pill-shine" d="M7.6 11.6A9.2 9.2 0 0 1 13.4 6.2" />
    </>
  ),
  capsule: (
    <g transform={TILTED}>
      <path className="pill-body" d="M16 9.6H8.4a6.4 6.4 0 0 0 0 12.8H16Z" />
      <path className="pill-pale" d="M16 9.6h7.6a6.4 6.4 0 0 1 0 12.8H16Z" />
      <path className="pill-shade" d="M2.6 18a6.4 6.4 0 0 0 5.8 4.4h15.2a6.4 6.4 0 0 0 5.8-4.4Z" />
      <path className="pill-cut" d="M16 9.6v12.8" />
      <rect className="pill-edge" x="2" y="9.6" width="28" height="12.8" rx="6.4" />
      <path className="pill-shine" d="M7.4 12.6h5.4M19.4 12.6h5" />
    </g>
  ),
  softgel: (
    <g transform={TILTED}>
      <ellipse className="pill-body" cx="16" cy="16" rx="13.6" ry="8.2" />
      <path className="pill-shade" d="M3.6 18.4C6 22 10.6 24.2 16 24.2s10-2.2 12.4-5.8c-3 1.5-7.2 2.4-12.4 2.4s-9.4-.9-12.4-2.4Z" />
      <ellipse className="pill-glow" cx="20.5" cy="18.6" rx="5.4" ry="2.1" />
      <path className="pill-shine" d="M7.4 12.7c1.8-1.5 4-2.4 6.6-2.6" />
    </g>
  ),
  powder: (
    <>
      <path className="pill-body" d="M4.6 17.6C6 11 9.4 6.6 13.8 6.6s7.8 4.4 9.2 11Z" />
      <path className="pill-grains" d="M11 12.8h.01M15.2 10.6h.01M17.4 14.2h.01M13.2 15.4h.01M8.6 15.8h.01" />
      <path className="pill-cup" d="M3.4 17.6h20.8v2.2a6.6 6.6 0 0 1-6.6 6.6H10a6.6 6.6 0 0 1-6.6-6.6Z" />
      <path className="pill-edge" d="M24.2 19.4h5.6" />
      <path className="pill-shine" d="M6.6 20.4c.3 1.6 1.3 2.7 2.8 3.2" />
    </>
  ),
}

/** The drawn pill of a supplement. Its light edge lets every color be seen on every card. */
export function SupplementPill({ shape, color }: PillLook) {
  const style: CSSProperties = { '--pill': PILL_COLORS.find(({ key }) => key === color)!.value }
  return (
    <svg className="supplement-pill" viewBox="0 0 32 32" style={style} aria-hidden="true">
      {DRAWN[shape]}
    </svg>
  )
}
