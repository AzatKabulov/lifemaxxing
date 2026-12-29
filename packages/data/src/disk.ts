import { BLANK, type Change, type Table } from '@lifemaxxxing/core'
import { openDB, type DBSchema } from 'idb'
import type { Found } from './server.ts'

/** One thing the owner did, with everything that changed because of it. It is saved and undone as a whole. */
export interface Step {
  readonly id: string
  readonly changes: readonly Change[]
}

/** For every table, the newest `updated_at` that was loaded. */
export type Marks = Partial<Record<Table, string>>

export interface Kept {
  /** The rows the way the server has them. */
  rows: Found[]
  /** What the server doesn't have yet, the oldest step first. */
  queue: Step[]
  /** Null as long as the rows were never loaded completely. */
  marks: Marks | null
}

/** What survives a reload. All tabs share it, and what it says counts when they disagree. */
export interface Disk {
  read: () => Promise<Kept>
  add: (step: Step) => Promise<void>
  /** Adds steps that a closed page could not write down any more. What is in the queue already is not added again. */
  rescue: (steps: readonly Step[]) => Promise<void>
  next: () => Promise<Step | undefined>
  /** The server has this step now, and gave these rows back. */
  saved: (step: Step, news: readonly Found[]) => Promise<void>
  /** The server refuses this step. It leaves the queue, but it is not thrown away. */
  aside: (step: Step, why: string) => Promise<void>
  /**
   * `news` are only what changed since the last time. They are worth something on top of all the other rows, so when
   * those are gone, because another tab signed out for example, the news are not kept either. Otherwise a part
   * would look like everything, and the rest would never be loaded again. The same is true for the rows of a step.
   */
  loaded: (rows: readonly Found[], marks: Marks, what: 'all' | 'news') => Promise<void>
  /** Forgets everything. */
  clear: () => Promise<void>
  close: () => void
}

interface Shelves extends DBSchema {
  rows: { key: [Table, string]; value: Found }
  /** The browser numbers the steps. A clock would not do: it can be set back between two clicks. */
  queue: { key: number; value: Step }
  aside: { key: number; value: { step: Step; why: string; at: string } }
  facts: { key: 'shape' | 'marks'; value: string | Marks }
}

/** All tables with their columns. When they change, the copied rows are loaded again. */
const SHAPE = Object.entries(BLANK)
  .map(([table, row]) => `${table}: ${Object.keys(row).join(' ')}`)
  .join('\n')

/** Rows of different tables can have the same id. */
const keyOf = ({ table, row }: Found): [Table, string] => [table, row.id]

/** The copy in the browser's own database, one for each person. */
export async function openDisk(userId: string): Promise<Disk> {
  const db = await openDB<Shelves>(`lifemaxxxing-${userId}`, 1, {
    upgrade(empty) {
      empty.createObjectStore('rows')
      empty.createObjectStore('queue', { autoIncrement: true })
      empty.createObjectStore('aside', { autoIncrement: true })
      empty.createObjectStore('facts')
    },
    // A newer version of the site wants to rebuild it from another tab, and may not have to wait for this one.
    blocking: (_from, _to, event) => (event.target as IDBDatabase).close(),
  })

  const opening = db.transaction(['rows', 'facts'], 'readwrite')
  const facts = opening.objectStore('facts')
  if ((await facts.get('shape')) !== SHAPE) {
    await Promise.all([opening.objectStore('rows').clear(), facts.delete('marks'), facts.put(SHAPE, 'shape')])
  }
  await opening.done

  // Every writing ends with `commit`, so a tab that is closed right after a click has still written it.
  return {
    async read() {
      const tx = db.transaction(['rows', 'queue', 'facts'])
      const [rows, queue, marks] = await Promise.all([
        tx.objectStore('rows').getAll(),
        tx.objectStore('queue').getAll(),
        tx.objectStore('facts').get('marks'),
        tx.done,
      ])
      return { rows, queue, marks: (marks as Marks | undefined) ?? null }
    },

    async add(step) {
      const tx = db.transaction('queue', 'readwrite')
      const adding = tx.store.add(step)
      tx.commit()
      await Promise.all([adding, tx.done])
    },

    async rescue(steps) {
      const tx = db.transaction('queue', 'readwrite')
      const known = new Set((await tx.store.getAll()).map(({ id }) => id))
      const adding = steps.filter(({ id }) => !known.has(id)).map((step) => tx.store.add(step))
      tx.commit()
      await Promise.all([...adding, tx.done])
    },

    async next() {
      const cursor = await db.transaction('queue').store.openCursor()
      return cursor?.value
    },

    async saved(step, news) {
      const tx = db.transaction(['queue', 'rows', 'facts'], 'readwrite')
      const shelf = tx.objectStore('rows')
      const rows = (await tx.objectStore('facts').get('marks')) ? news : []
      const putting = rows.map((found) => shelf.put(found, keyOf(found)))
      let cursor = await tx.objectStore('queue').openCursor()
      while (cursor && cursor.value.id !== step.id) cursor = await cursor.continue()
      const leaving = cursor?.delete()
      tx.commit()
      await Promise.all([...putting, leaving, tx.done])
    },

    async aside(step, why) {
      const tx = db.transaction(['queue', 'aside'], 'readwrite')
      const keeping = tx.objectStore('aside').add({ step, why, at: new Date().toISOString() })
      let cursor = await tx.objectStore('queue').openCursor()
      while (cursor && cursor.value.id !== step.id) cursor = await cursor.continue()
      const leaving = cursor?.delete()
      tx.commit()
      await Promise.all([keeping, leaving, tx.done])
    },

    async loaded(rows, marks, what) {
      const tx = db.transaction(['rows', 'facts'], 'readwrite')
      const [shelf, notes] = [tx.objectStore('rows'), tx.objectStore('facts')]
      if (what === 'news' && !(await notes.get('marks'))) return tx.done
      const putting = rows.map((found) => shelf.put(found, keyOf(found)))
      const marking = notes.put(marks, 'marks')
      tx.commit()
      await Promise.all([...putting, marking, tx.done])
    },

    async clear() {
      const tx = db.transaction(['rows', 'queue', 'aside', 'facts'], 'readwrite')
      const clearing = [
        tx.objectStore('rows').clear(),
        tx.objectStore('queue').clear(),
        tx.objectStore('aside').clear(),
        tx.objectStore('facts').delete('marks'),
      ]
      tx.commit()
      await Promise.all([...clearing, tx.done])
    },

    close: () => db.close(),
  }
}

/** The same without the browser's database: for a browser that has none, or when it is full. A reload forgets it. */
export function memoryDisk({ rows, queue, marks }: Kept = { rows: [], queue: [], marks: null }): Disk {
  const shelf = new Map<string, Found>()
  const put = (more: readonly Found[]) => {
    for (const found of more) shelf.set(`${found.table} ${found.row.id}`, found)
  }
  put(rows)
  let steps = queue
  let known = marks
  const leave = ({ id }: Step) => {
    steps = steps.filter((step) => step.id !== id)
  }
  return {
    read: async () => ({ rows: [...shelf.values()], queue: steps, marks: known }),
    add: async (step) => {
      steps = [...steps, step]
    },
    rescue: async (lost) => {
      const known = new Set(steps.map(({ id }) => id))
      steps = [...steps, ...lost.filter(({ id }) => !known.has(id))]
    },
    next: async () => steps[0],
    saved: async (step, news) => {
      if (known) put(news)
      leave(step)
    },
    aside: async (step) => leave(step),
    loaded: async (more, newer, what) => {
      if (what === 'news' && !known) return
      put(more)
      known = newer
    },
    clear: async () => {
      shelf.clear()
      steps = []
      known = null
    },
    close: () => undefined,
  }
}
