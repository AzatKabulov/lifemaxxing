import { NO_ROWS, type Tables, type World } from './changes.ts'

interface Setup {
  now?: string
  timezone?: string
  rows?: Tables
}

/** Only for tests: a world with a clock that stands still and ids that count up. It is Wednesday, 09:00. */
export function makeWorld({ now = '2027-03-10T09:00:00.000Z', timezone = 'UTC', rows = NO_ROWS }: Setup = {}): World {
  let count = 0
  return {
    rows,
    now: new Date(now),
    timezone,
    userId: '00000000-0000-4000-8000-000000000001',
    newId: () => {
      count += 1
      return `00000000-0000-4000-9000-${String(count).padStart(12, '0')}`
    },
  }
}
