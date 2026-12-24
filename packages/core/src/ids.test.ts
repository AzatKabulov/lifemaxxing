import { describe, expect, test } from 'vitest'
import { fixedId } from './ids.ts'

const me = '00000000-0000-4000-8000-000000000001'
const someoneElse = '00000000-0000-4000-8000-000000000002'

describe('an id worked out from a name', () => {
  test('is made the standard way, so SQL and a phone app get the same one', () => {
    // The example of RFC 9562, appendix A.4
    expect(fixedId('6ba7b810-9dad-11d1-80b4-00c04fd430c8', 'www.example.com')).toBe('2ed6657d-e927-568b-95e1-2665a8aea6a2')
  })

  // Worked out with another program. The lengths around 55 and 64 bytes are where this kind of sum goes wrong.
  test.each([
    ['profile', '0b544477-3395-53d4-89a5-5d7b231df635'],
    ['x'.repeat(39), 'bf3642f1-5415-559e-a726-be079efa001f'],
    ['x'.repeat(40), '406accd9-6813-5d77-95c7-7745d44f3f7b'],
    ['x'.repeat(48), '1eb211b9-2093-58bd-9321-21c6ed284465'],
    ['log:item:10000000-0000-4000-8000-000000000002:a-name-that-needs-two-blocks', '1e58bfd5-8a94-5b62-9a00-240144fbff53'],
    ['ä ö ü 水', '2e2fdd47-0105-5d29-a3c2-780ca82146f7'],
  ])('%s', (name, id) => {
    expect(fixedId(me, name)).toBe(id)
  })

  test('is always the same for one person, and different for another person or name', () => {
    expect(fixedId(me, 'area:body')).toBe(fixedId(me, 'area:body'))
    expect(fixedId(me, 'area:body')).not.toBe(fixedId(someoneElse, 'area:body'))
    expect(fixedId(me, 'area:body')).not.toBe(fixedId(me, 'area:mind'))
  })
})
