import {
  apply,
  changedRow,
  NO_ROWS,
  rowId,
  same,
  TABLES,
  undo as turnAround,
  type Change,
  type Row,
  type Table,
  type Tables,
  type World,
} from '@lifemaxxxing/core'
import { memoryDisk, openDisk, type Disk, type Kept, type Marks, type Step } from './disk.ts'
import { openPocket } from './pocket.ts'
import { Refused, type Found, type Server, type Since } from './server.ts'

export interface State {
  /** The rows as the screen shows them. Null until they are there for the first time. */
  readonly rows: Tables | null
  /** How many steps the server doesn't have yet. */
  readonly waiting: number
  /** How often in a row the server could not be reached. */
  readonly failed: number
  /** Whether a reload would find everything again, also what the server doesn't have yet. */
  readonly kept: boolean
  /** When the server last gave its news to this tab, like `Date.now()`. Null: not in this visit, so the rows can be old. */
  readonly loadedAt: number | null
}

/** What a step did, for messages. It can look at the planner before and after it. */
export type Words = string | ((before: World, after: World) => string)

export interface Store {
  read: () => State
  subscribe: (tell: () => void) => () => void
  /** Does something. It shows at once, gets saved in the background, and Undo can take it back. */
  act: (make: (world: World) => Change[], words?: Words) => Step | null
  /** The same for things the owner didn't do, so Undo doesn't touch them. */
  quietly: (make: (world: World) => Change[]) => Step | null
  /** Takes back this step, or the last one of this tab. Gives back its words, or null when there was nothing to undo. */
  undo: (step?: Step) => string | null
  /** The owner is back, or the connection is. */
  wake: () => void
  /** Another tab may have been closed in the middle of something. What it left in the pocket goes on here. */
  takeOver: () => void
  /** For signing out: nothing stays on this laptop. */
  forget: () => Promise<void>
  close: () => void
}

export interface StoreOptions {
  userId: string
  server: Server
  timezone: () => string
  /** What every visit begins with, as soon as the rows are there: start values that are still missing. */
  begin?: (world: World) => Change[]
  /** The server said no, and the screen went back to what it has. */
  onRefused?: (step: Step, error: Refused) => void
  /** Something failed that nobody has to do anything about: it will be tried again, or it goes on without it. */
  onTrouble?: (error: unknown) => void
  /** How long to wait before the next try. */
  pause?: (failed: number) => number
  isHidden?: () => boolean
  now?: () => Date
  /** The browser's `localStorage`. With it, not even a step of the last moment before a page is closed gets lost. */
  storage?: Storage
}

/** 1, 2, 4, 8, 16 and then always 30 seconds. */
export const waitAfter = (failed: number): number => Math.min(30, 2 ** (failed - 1)) * 1000

/** After this time away, something may have changed on another laptop. */
const AWAY = 30_000
/** Two changes can cross on their way to the server, so loading always looks back a little. */
const OVERLAP = 60_000
const MOST_UNDO = 100
/** Now and then a browser never opens its database. Then the page goes on without it. */
const LONGEST_OPENING = 10_000

const isKept = ({ table }: Found) => table !== 'client_errors'
const changesOf = (steps: readonly Step[]) => steps.flatMap(({ changes }) => changes)

/** `updated_at` is only for loading. Nobody sees it. */
const looksSame = (a: Row, b: Row) => a === b || same({ ...a, updated_at: '' }, { ...b, updated_at: '' })

/** The rows with some of them replaced. Null takes a row away. */
function replace(rows: Tables, news: Iterable<[Table, string, Row | null]>): Tables {
  const next: Record<string, ReadonlyMap<string, Row>> = { ...rows }
  const own = new Map<Table, Map<string, Row>>()
  for (const [table, id, row] of news) {
    let copy = own.get(table)
    if (!copy) {
      copy = new Map(next[table])
      own.set(table, copy)
      next[table] = copy
    }
    if (row) copy.set(id, row)
    else copy.delete(id)
  }
  return own.size > 0 ? (next as unknown as Tables) : rows
}

const withFound = (rows: Tables, found: readonly Found[]) =>
  replace(
    rows,
    found.map(({ table, row }) => [table, row.id, row]),
  )

/** These rows, but what looks the same stays the same object, so nothing is drawn again without a reason. */
function keepSame(before: Tables, after: Tables): Tables {
  let isSame = true
  const tables = TABLES.map((table): [Table, ReadonlyMap<string, Row>] => {
    const old = before[table] as ReadonlyMap<string, Row>
    let changed = old.size !== after[table].size
    const rows = [...(after[table] as ReadonlyMap<string, Row>)].map(([id, row]): [string, Row] => {
      const known = old.get(id)
      if (known && looksSame(known, row)) return [id, known]
      changed = true
      return [id, row]
    })
    isSame &&= !changed
    return [table, changed ? new Map(rows) : old]
  })
  return isSame ? before : (Object.fromEntries(tables) as unknown as Tables)
}

function newest(marks: Marks, found: readonly Found[]): Marks {
  const next = { ...marks }
  for (const { table, row } of found) if (row.updated_at > (next[table] ?? '')) next[table] = row.updated_at
  return next
}

/**
 * Everything the app knows, and the way to change it.
 *
 * What the screen shows is always: the rows of the server, and on top of them the steps it doesn't have yet.
 * Both lie in the browser's database too, shared by all tabs. One tab at a time sends the steps, in their order.
 */
export function openStore({
  userId,
  server,
  timezone,
  begin = () => [],
  onRefused,
  onTrouble,
  pause = waitAfter,
  isHidden = () => false,
  now = () => new Date(),
  storage,
}: StoreOptions): Store {
  const name = `lifemaxxxing-${userId}`
  const pocket = openPocket(userId, storage)
  const listeners = new Set<() => void>()
  let state: State = { rows: null, waiting: 0, failed: 0, kept: true, loadedAt: null }
  let done: { step: Step; words: string }[] = []

  let disk: Disk = memoryDisk()
  /** The browser's database, after it failed. */
  let broken: Disk | undefined
  let onServer: Tables = NO_ROWS
  let queue: readonly Step[] = []
  let marks: Marks | null = null

  /** Counts what this tab writes, so that something read in the meantime is not taken for the newest. */
  let writes = 0
  /** Another tab wrote something that this one hasn't read yet. */
  let isBehind = false

  let isOpen = false
  let isRunning = false
  let shouldLoad = true
  let shouldSend = true
  let timer: ReturnType<typeof setTimeout> | undefined

  let isClosed = false
  const closing = new AbortController()
  const others = new BroadcastChannel(name)

  const publish = (part: Partial<State>) => {
    const isNews = (Object.keys(part) as (keyof State)[]).some((name) => part[name] !== state[name])
    if (!isNews) return
    state = { ...state, ...part }
    for (const tell of listeners) tell()
  }

  /** Starts something that nobody waits for. */
  const inBackground = (job: Promise<unknown>) => {
    job.catch((error: unknown) => onTrouble?.(error))
  }

  // -------------------------------------------------------------------------
  // The copy in the browser
  // -------------------------------------------------------------------------

  /** When the browser's database fails, because it is full or was cleared, this tab goes on without it. */
  async function onDisk<T>(job: (from: Disk) => Promise<T>): Promise<T> {
    const tried = disk
    try {
      return await job(tried)
    } catch (error) {
      // When several fail at the same time, the first one takes care of it.
      if (tried === disk) {
        if (!isClosed) onTrouble?.(error)
        const rows = TABLES.flatMap((table) => [...onServer[table].values()].map((row): Found => ({ table, row })))
        broken ??= tried
        disk = memoryDisk({ rows, queue: [...queue], marks })
        publish({ kept: false })
      }
      return await job(disk)
    }
  }

  async function write(job: (to: Disk) => Promise<void>): Promise<void> {
    writes += 1
    await onDisk(job)
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- this never leaves the site
    if (!isClosed) others.postMessage('changed')
  }

  /** The database of the browser has these steps now. When it is broken, they stay in the pocket until the server has them. */
  const isWritten = (steps: readonly Step[]) => {
    if (state.kept) for (const { id } of steps) pocket.drop(id)
  }

  /** Puts steps into the queue that a page left in the pocket when it was closed. Says whether there were any. */
  async function rescue(): Promise<boolean> {
    const lost = pocket.read()
    if (lost.length === 0) return false
    await write((to) => to.rescue(lost))
    isWritten(lost)
    return true
  }

  async function takeOver() {
    if (!isOpen || isClosed || !(await rescue())) return
    await catchUp()
    await run()
  }

  /** Takes over what the copy says. Other tabs may have changed it. */
  function adopt(kept: Kept) {
    // An empty copy is not a reason to forget what is on the screen.
    if (!kept.marks && state.rows) return
    queue = kept.queue
    marks = kept.marks
    if (!marks) return
    onServer = withFound(NO_ROWS, kept.rows)
    const rows = apply(onServer, changesOf(queue))
    show(state.rows ? keepSame(state.rows, rows) : rows)
    // The tab that made these steps sends them. In case it was closed before that, this one has a look later.
    if (queue.length > 0) {
      shouldSend = true
      if (!isRunning) timer ??= setTimeout(run, pause(3))
    }
  }

  /** Reads the copy. When more news come in the meantime, it is read once more, but not once for each of them. */
  let reading: Promise<void> | undefined
  function catchUp(): Promise<void> {
    isBehind = true
    reading ??= readAll().finally(() => {
      reading = undefined
    })
    return reading
  }

  async function readAll() {
    while (isBehind) {
      isBehind = false
      const before = writes
      const kept = await onDisk((from) => from.read())
      if (isClosed) return
      if (before === writes) adopt(kept)
      else isBehind = true
    }
  }

  // -------------------------------------------------------------------------
  // The screen
  // -------------------------------------------------------------------------
  function show(rows: Tables) {
    const isFirst = !state.rows
    publish({ rows, waiting: queue.length })
    if (isFirst) take(begin(world(rows)))
  }

  const world = (rows: Tables): World => ({
    rows,
    now: now(),
    timezone: timezone(),
    userId,
    newId: () => crypto.randomUUID(),
  })

  /** One row the way the screen shows it. */
  function shown(table: Table, id: string): Row | null {
    const mine = changesOf(queue).filter((change) => change.table === table && rowId(change) === id)
    return mine.reduce<Row | undefined>(changedRow, onServer[table].get(id)) ?? null
  }

  /** The server has these rows now, and `step` is no longer waiting. */
  function settle(found: readonly Found[], step?: Step) {
    onServer = withFound(onServer, found)
    if (step) queue = queue.filter(({ id }) => id !== step.id)
    const { rows } = state
    if (!rows) return
    const touched = [
      ...found.map(({ table, row }): [Table, string] => [table, row.id]),
      ...(step?.changes ?? []).map((change): [Table, string] => [change.table, rowId(change)]),
    ]
    const different = touched.flatMap(([table, id]): [Table, string, Row | null][] => {
      const [old, row] = [rows[table].get(id), shown(table, id)]
      return old && row && looksSame(old, row) ? [] : [[table, id, row]]
    })
    show(replace(rows, different))
  }

  function take(changes: Change[]): Step | null {
    const { rows } = state
    if (!rows || isClosed || changes.length === 0) return null
    const step: Step = { id: crypto.randomUUID(), changes }
    queue = [...queue, step]
    // First the database and then the pocket. So when another tab finds it there, it is on its way into the queue already.
    inBackground(write((to) => to.add(step)).then(() => isWritten([step])))
    pocket.put(step)
    publish({ rows: apply(rows, changes), waiting: queue.length })
    shouldSend = true
    inBackground(run())
    return step
  }

  // -------------------------------------------------------------------------
  // The server
  // -------------------------------------------------------------------------
  async function pull() {
    // Another tab may have loaded everything while this one was waiting for its turn.
    if (!state.rows) await catchUp()
    const since: Since = Object.fromEntries(
      Object.entries(marks ?? {}).map(([table, mark]) => [table, new Date(Date.parse(mark) - OVERLAP).toISOString()]),
    )
    const found = (await server.load(since)).filter(isKept)
    if (isClosed) return
    const loadedAt = now().getTime()
    // The first time the copy needs all of them, also what this tab has just sent.
    const fresh = marks ? found.filter(({ table, row }) => onServer[table].get(row.id)?.updated_at !== row.updated_at) : found
    const newer = newest(marks ?? {}, found)
    const what = marks ? 'news' : 'all'
    if (fresh.length > 0 || !same(marks, newer)) await write((to) => to.loaded(fresh, newer, what))
    marks = newer
    if (state.rows) settle(fresh)
    else {
      onServer = withFound(onServer, fresh)
      show(apply(onServer, changesOf(queue)))
    }
    // Last, so whoever waits for it finds the news in the rows.
    publish({ loadedAt })
  }

  async function push() {
    for (;;) {
      const step = await onDisk((from) => from.next())
      if (!step || isClosed) return
      // Without the browser's database every tab has a queue of its own. Sent twice, it could go over something newer.
      if (!state.kept && pocket.isTaken(step.id)) {
        await write((to) => to.saved(step, []))
        settle([], step)
        shouldLoad = true
        continue
      }
      let found: Found[] = []
      let refusal: Refused | null = null
      try {
        found = (await server.save(step.changes)).filter(isKept)
      } catch (error) {
        if (!(error instanceof Refused)) throw error
        refusal = error
      }
      if (isClosed) return
      // It must not come back, over newer changes, if the page that made it was closed.
      pocket.drop(step.id)
      await write((to) => (refusal ? to.aside(step, refusal.message) : to.saved(step, found)))
      // If it lies there too, it has to leave. The next visit would send it again, over newer changes.
      await broken?.saved(step, []).catch(() => undefined)
      settle(found, step)
      publish({ failed: 0 })
      if (refusal) {
        // It may have saved a part of the step before it said no.
        shouldLoad = true
        onRefused?.(step, refusal)
      }
    }
  }

  /**
   * Sends and loads what is to be done. Sending comes first: what the owner did has to arrive even if loading fails.
   * Only one tab at a time does this, and never while it waits for the next try.
   */
  async function run(): Promise<void> {
    clearTimeout(timer)
    timer = undefined
    if (isRunning) return
    isRunning = true
    while (shouldLoad || shouldSend) {
      const isLoading = shouldLoad
      shouldLoad = false
      shouldSend = false
      try {
        await navigator.locks.request(name, { signal: closing.signal }, async () => {
          await push()
          if (isLoading) await pull()
        })
        if (isClosed) return
        publish({ failed: 0 })
      } catch (error) {
        if (isClosed) return
        shouldLoad ||= isLoading
        shouldSend = true
        publish({ failed: state.failed + 1 })
        onTrouble?.(error)
        timer = setTimeout(run, pause(state.failed))
        break
      }
    }
    isRunning = false
  }

  others.addEventListener('message', () => {
    isBehind = true
    if (!isHidden()) inBackground(catchUp())
  })

  async function start() {
    const opening = openDisk(userId)
    const late = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error("The browser's database never opened")), LONGEST_OPENING)
    })
    try {
      disk = await Promise.race([opening, late])
    } catch (error) {
      onTrouble?.(error)
      publish({ kept: false })
      // Should it still open one day, nobody needs it any more.
      opening.then((tooLate) => tooLate.close()).catch(() => undefined)
    }
    if (isClosed) return disk.close()
    isOpen = true
    await rescue()
    await catchUp()
    await run()
  }
  inBackground(start())

  function close() {
    isClosed = true
    clearTimeout(timer)
    closing.abort()
    others.close()
    disk.close()
  }

  return {
    read: () => state,
    subscribe(tell) {
      listeners.add(tell)
      return () => listeners.delete(tell)
    },
    act(make, words = '') {
      if (!state.rows) return null
      const before = world(state.rows)
      const step = take(make(before))
      if (step) {
        const said = typeof words === 'string' ? words : words(before, { ...before, rows: state.rows })
        done = [...done, { step, words: said }].slice(-MOST_UNDO)
      }
      return step
    },
    quietly: (make) => state.rows && take(make(world(state.rows))),
    undo(only) {
      while (state.rows) {
        const last = only ? done.find(({ step }) => step.id === only.id) : done.at(-1)
        if (!last) return null
        done = done.filter((entry) => entry !== last)
        if (take(turnAround(world(state.rows), last.step.changes))) return last.words
      }
      return null
    },
    wake() {
      // At the start, everything is read and loaded anyway.
      if (!isOpen) return
      const away = now().getTime() - (state.loadedAt ?? 0) >= AWAY
      if (isBehind || away) inBackground(catchUp())
      shouldLoad ||= away
      inBackground(run())
      inBackground(takeOver())
    },
    takeOver: () => inBackground(takeOver()),
    async forget() {
      isClosed = true
      pocket.clear()
      try {
        await Promise.all([disk.clear(), broken?.clear()])
      } finally {
        close()
      }
    },
    close,
  }
}
