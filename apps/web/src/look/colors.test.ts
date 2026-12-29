import { readFileSync } from 'node:fs'
import { COLORS } from '@lifemaxxxing/core'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

/** All `--name: value` pairs of one block. */
const values = (block: string): Record<string, string> =>
  Object.fromEntries([...block.matchAll(/--([\w-]+):\s*([^;}]+)/g)].map(([, name, value]) => [name!, value!.trim().toLowerCase()]))

/** The preview has one block for each color, in the order of its circles. */
const approved = [...read('../../../../design/preview.html').matchAll(/\{(--bg:[^}]*)\}/g)].map(([, block]) => values(block!))

const css = read('./colors.css')
const ours = (key: string) => {
  const block = new RegExp(`\\[data-color='${key}'\\]\\s*\\{([^}]*)\\}`).exec(css)
  return values(block?.[1] ?? '')
}

describe('the 7 colors', () => {
  it('are all in the preview', () => {
    expect(approved).toHaveLength(COLORS.length)
  })

  it.each(COLORS.map(({ key, name }, i) => [name, key, i] as const))('%s is the one that was approved', (_, key, i) => {
    expect(ours(key)).toEqual(approved[i])
  })
})
