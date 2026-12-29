import type { Row, Table } from '@lifemaxxxing/core'
import { expect, type Page } from '@playwright/test'

// The demo copy of the site saves into a made-up server that keeps its rows in `localStorage`, under the name "twin".

/** The made-up server is empty, as for an owner who never opened the planner. Without this it has a made-up day. */
export async function startEmpty(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (localStorage.getItem('twin') === null) localStorage.setItem('twin', '{"clock":0,"rows":{}}')
  })
}

/** What the made-up server has in this table. */
export const onTwin = (page: Page, table: Table): Promise<Row[]> =>
  page.evaluate((name) => JSON.parse(localStorage.getItem('twin') ?? '{}').rows?.[name] ?? [], table)

/** Takes the made-up server away. Unlike `setOffline` it lets the page itself be loaded again. */
export const unplug = (page: Page): Promise<void> => page.evaluate(() => localStorage.setItem('twin-off', ''))

export const plugIn = (page: Page): Promise<void> =>
  page.evaluate(() => {
    localStorage.removeItem('twin-off')
    dispatchEvent(new Event('online'))
  })

/**
 * Everything this browser keeps for itself goes. What is still there after that comes from the server.
 * Changes go to the server one after the other. Those that still wait here are let through first, otherwise the test
 * itself would delete them. Without a server they can't go anywhere, and they are deleted with the rest.
 */
export async function forgetCopy(page: Page): Promise<void> {
  const forget = () =>
    page.evaluate(async () => {
      const isOff = localStorage.getItem('twin-off') !== null
      for (const { name } of await indexedDB.databases()) {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const opening = indexedDB.open(name!)
          opening.addEventListener('success', () => resolve(opening.result))
          opening.addEventListener('error', () => reject(new Error('It does not open')))
        })
        const names = [...db.objectStoreNames]
        const all = db.transaction(names, 'readwrite')
        const done = new Promise((resolve) => all.addEventListener('complete', resolve))
        const waiting = all.objectStore('queue').count()
        let isWaiting = false
        waiting.addEventListener('success', () => {
          isWaiting = !isOff && waiting.result > 0
          if (!isWaiting) for (const store of names) all.objectStore(store).clear()
        })
        await done
        db.close()
        if (isWaiting) return false
      }
      for (const name of Object.keys(localStorage)) if (/^(?:look|lifemaxxxing-)/.test(name)) localStorage.removeItem(name)
      return true
    })
  await expect.poll(forget, { message: 'The last changes did not reach the server' }).toBe(true)
}
