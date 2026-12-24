/** The 7 colors of the approved look. Their values belong to each app, the names are the same everywhere. */
export const COLORS = [
  { key: 'phthalo', name: 'Phthalo green' },
  { key: 'midnight', name: 'Midnight blue' },
  { key: 'violet', name: 'Violet' },
  { key: 'red', name: 'Dark red' },
  { key: 'orange', name: 'Burnt orange' },
  { key: 'gold', name: 'Gold' },
  { key: 'graphite', name: 'Graphite' },
] as const

export type ColorKey = (typeof COLORS)[number]['key']

export const isColor = (value: unknown): value is ColorKey => COLORS.some(({ key }) => key === value)
