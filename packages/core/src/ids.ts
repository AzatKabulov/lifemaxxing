/**
 * New things get a random id. Rows that may exist only once get an id worked out from the user and a name,
 * so a second device cannot make a double: a UUID of version 5, the same that SQL's `uuid_generate_v5` makes.
 */
export function fixedId(userId: string, name: string): string {
  const space = userId.replaceAll('-', '').match(/../g)?.map((hex) => Number.parseInt(hex, 16)) ?? []
  const hex = sha1([...space, ...utf8(name)])
    .slice(0, 4)
    .map((word) => (word >>> 0).toString(16).padStart(8, '0'))
    .join('')
  const variant = ((Number.parseInt(hex.charAt(16), 16) & 3) | 8).toString(16)
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20)}`
}

const utf8 = (text: string): number[] =>
  [...encodeURIComponent(text).matchAll(/%(..)|./g)].map(([sign, hex]) => (hex ? Number.parseInt(hex, 16) : sign.charCodeAt(0)))

const turn = (word: number, by: number) => (word << by) | (word >>> (32 - by))

/** The sum behind this kind of id. It protects nothing, it only spreads names evenly. */
function sha1(bytes: readonly number[]): number[] {
  const words = Array.from({ length: (((bytes.length + 8) >> 6) + 1) * 16 }, () => 0)
  for (const [i, byte] of [...bytes, 0x80].entries()) words[i >> 2]! |= byte << (24 - (i % 4) * 8)
  words[words.length - 1] = bytes.length * 8

  const sum = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0] as [number, number, number, number, number]
  for (let block = 0; block < words.length; block += 16) {
    const w = words.slice(block, block + 16)
    for (let i = 16; i < 80; i++) w[i] = turn(w[i - 3]! ^ w[i - 8]! ^ w[i - 14]! ^ w[i - 16]!, 1)
    let [a, b, c, d, e] = sum
    for (let i = 0; i < 80; i++) {
      let mix = b ^ c ^ d
      if (i < 20) mix = (b & c) | (~b & d)
      else if (i >= 40 && i < 60) mix = (b & c) | (b & d) | (c & d)
      const step = [0x5a827999, 0x6ed9eba1, 0x8f1bbcdc, 0xca62c1d6][Math.floor(i / 20)]!
      const next = (turn(a, 5) + mix + e + step + w[i]!) | 0
      ;[a, b, c, d, e] = [next, a, turn(b, 30), c, d]
    }
    for (const [i, word] of [a, b, c, d, e].entries()) sum[i] = (sum[i]! + word) | 0
  }
  return sum
}
