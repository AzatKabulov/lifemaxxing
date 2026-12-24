/** The dot numbers of the approved look: every sign is a small grid of dots, seven rows high. */
export const DOT_ROWS = 7

export const GLYPHS: Readonly<Record<string, readonly string[]>> = {
  '0': ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  ':': ['0', '0', '1', '0', '1', '0', '0'],
  '.': ['0', '0', '0', '0', '0', '0', '1'],
  '-': ['0000', '0000', '0000', '1111', '0000', '0000', '0000'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '%': ['11001', '11001', '00010', '00100', '01000', '10011', '10011'],
  h: ['10000', '10000', '10110', '11001', '10001', '10001', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
}

const GAP = ['000', '000', '000', '000', '000', '000', '000'] as const

export interface DotSign {
  sign: string
  /** The column in which this sign starts. */
  x: number
  rows: readonly string[]
}

/** Puts signs next to each other with one empty column between them. Signs without dots become a gap. */
export function dotText(text: string): { signs: DotSign[]; columns: number } {
  const signs: DotSign[] = []
  let x = 0
  for (const sign of text) {
    const rows = GLYPHS[sign] ?? GAP
    signs.push({ sign, x, rows })
    x += rows[0]!.length + 1
  }
  return { signs, columns: Math.max(0, x - 1) }
}
