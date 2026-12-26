import type { Page } from '@playwright/test'
import { startEmpty } from './twin.ts'

// The made-up day is the one of the approved preview: Friday, 10 September, ten past one.

interface Opening {
  /** Friday's clock stands still there. */
  at?: string
  path?: string
  /** A planner that was never used, instead of the made-up day. */
  empty?: boolean
  /** The morning check-in was not done yet, so it opens by itself. */
  morning?: boolean
}

export async function openDay(page: Page, { at = '13:10', path = '/', empty = false, morning = false }: Opening = {}) {
  await page.clock.setFixedTime(new Date(`2027-09-10T${at}:00Z`))
  if (empty) await startEmpty(page)
  if (morning) await page.addInitScript(() => localStorage.setItem('twin-fresh-morning', ''))
  await page.goto(path)
  await page.getByRole('region', { name: 'Rings' }).waitFor()
}

export const field = (page: Page) => page.getByRole('textbox', { name: 'Tell me your day' })
/** What the field suggests. A card can suggest the same, as "Meditate" for every day. */
export const suggestion = (page: Page, title: string) =>
  page.getByRole('region', { name: 'Tell me your day' }).getByRole('button', { name: `Add ${title}` })
export const check = (page: Page, title: string) => page.getByRole('checkbox', { name: title, exact: true })
/** The words of a line. A click on them opens it. */
export const words = (page: Page, title: string) =>
  page.getByRole('region', { name: 'Day list' }).getByRole('listitem').getByRole('button', { name: new RegExp(`^${title}`) })
export const sheet = (page: Page) => page.getByRole('dialog')
export const message = (page: Page) => page.getByRole('status')
/** The newest message: an older one can still be on its way out. */
export const undo = (page: Page) => message(page).getByRole('button', { name: 'Undo' }).last().click()

/** Everything the day list says, part by part. A star is a tick. */
export const dayList = (page: Page): Promise<Record<string, string[]>> =>
  page.getByRole('region', { name: 'Day list' }).evaluate((card) => {
    // oxlint-disable-next-line unicorn/consistent-function-scoping -- this whole function runs in the page
    const lines = (list: Element | null) =>
      [...(list?.querySelectorAll('li:not([inert])') ?? [])].map(
        (line) =>
          `${line.querySelector('time')?.textContent} ${(line.querySelector('.line-words') as HTMLElement).innerText.replaceAll('\n', ', ')}` +
          (line.querySelector('[aria-checked="true"]') ? ' *' : ''),
      )
    const parts = [...card.querySelectorAll('section')].map((part) => [part.querySelector('h3')!.textContent, lines(part)] as const)
    return Object.fromEntries([...parts, ['Done', lines(card.querySelector('.day-done:not([hidden])'))]].filter(([, all]) => all.length > 0))
  })
