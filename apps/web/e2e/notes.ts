import { BLANK, type Note } from '@lifemaxxing/core'
import { expect, type Page } from '@playwright/test'
import { onTwin } from './twin.ts'

// The page Notes, on the made-up Friday, 10 September.

interface Opening {
  color?: string
  path?: string
}

export async function openNotes(page: Page, { color, path = '/notes' }: Opening = {}) {
  await page.clock.setFixedTime(new Date('2027-09-10T13:10:00Z'))
  if (color) await page.addInitScript((color) => localStorage.setItem('look', JSON.stringify({ color })), color)
  await page.goto(path)
  await search(page).or(title(page)).first().waitFor()
}

export const title = (page: Page) => page.getByRole('textbox', { name: 'Title' })
export const text = (page: Page) => page.getByRole('textbox', { name: 'Text' })
export const search = (page: Page) => page.getByRole('searchbox', { name: 'Search your notes' })
const list = (page: Page) => page.getByRole('region', { name: 'All notes' })
export const row = (page: Page, name: string) => list(page).getByRole('link', { name: new RegExp(`^${name}`) })
export const names = (page: Page) => list(page).locator('.note-row b').allInnerTexts()
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

/** A new note, with the keys in its title. */
export async function startNote(page: Page) {
  await button(page, 'New note').click()
  await expect(title(page)).toBeFocused()
}

/** What the made-up server has of a note. */
export const onServer = async (page: Page, name: string): Promise<Note | undefined> =>
  ((await onTwin(page, 'notes')) as Note[]).find((note) => note.title === name && !note.deleted_at)

/** The made-up server has these notes and nothing else. */
export const startWith = (page: Page, notes: Partial<Note>[]) => {
  const at = '2027-09-09T09:00:00.000Z'
  const rows = notes.map((note, i) => ({
    ...BLANK.notes,
    id: `00000000-0000-4000-9000-${String(i).padStart(12, '0')}`,
    user_id: '00000000-0000-4000-8000-000000000001',
    body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: note.plain }] }] },
    edited_at: at,
    created_at: at,
    updated_at: at,
    deleted_at: null,
    ...note,
  }))
  return page.addInitScript((twin) => {
    if (localStorage.getItem('twin') === null) localStorage.setItem('twin', twin)
  }, JSON.stringify({ clock: 0, rows: { notes: rows } }))
}
