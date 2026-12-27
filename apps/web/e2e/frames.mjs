// Are the moves smooth? Runs every move with a real mouse and measures each frame: `pnpm frames`.
// It needs a real graphics card, so it runs on the laptop and not on GitHub.
// Limits from docs/DESIGN.md: 95% of the frames under 16.7 ms, and always a reaction within 100 ms.
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { chromium } from '@playwright/test'
import { DEMO } from './port.ts'
import { putTasks } from './tasks.ts'
import { weekRows } from './week.ts'

const LIMIT = 16.7
const WORST = 100
const only = process.argv[2]
const GPU = ['--use-angle=d3d11', '--enable-gpu-rasterization', '--ignore-gpu-blocklist']

const middle = async (target) => {
  const box = await target.boundingBox()
  return [box.x + box.width / 2, box.y + box.height / 2]
}
const click = async (page, target) => page.mouse.click(...(await middle(target)))
const button = (page, name) => page.getByRole('button', { name, exact: true }).first()
const link = (page, name) => page.getByRole('link', { name, exact: true })
const check = (page, name) => page.getByRole('checkbox', { name, exact: true })
const supplement = (page, name) => page.getByRole('region', { name: 'Supplements' }).getByRole('checkbox', { name, exact: true })
const day = (page, name) => page.getByRole('radio', { name })

/** From one place to another, as fast as a hand. */
async function glide(page, from, to, steps = 30) {
  for (let step = 1; step <= steps; step += 1) {
    await page.mouse.move(from[0] + ((to[0] - from[0]) * step) / steps, from[1] + ((to[1] - from[1]) * step) / steps)
    await page.waitForTimeout(8)
  }
}

/** Takes a line of the day and pulls it from place to place. */
async function dragLine(page, title, ...places) {
  let from = await middle(page.locator('.day-list [data-line]').filter({ hasText: title }))
  await page.mouse.move(...from)
  await page.mouse.down()
  for (const to of places) {
    await glide(page, from, to)
    from = to
    await page.waitForTimeout(120)
  }
}

/** Throws the top card of the quick tasks to the side. */
async function swipe(page, by) {
  const [x, y] = await middle(page.locator('.quick-card').first())
  await page.mouse.move(x, y)
  await page.mouse.down()
  await glide(page, [x, y], [x + by, y], 12)
  await page.mouse.up()
  await page.waitForTimeout(700)
}

/** Clicks on the glass four times and then stirs the water. */
async function pourWater(page) {
  const glass = page.getByRole('button', { name: 'Pour a glass' })
  await glass.scrollIntoViewIfNeeded()
  const [x, y] = await middle(glass)
  await page.mouse.move(x, y)
  for (let i = 0; i < 4; i += 1) {
    await page.mouse.click(x - 30 + i * 20, y)
    await page.waitForTimeout(250)
  }
  await glide(page, [x - 50, y], [x + 50, y])
  await glide(page, [x + 50, y], [x - 50, y])
  await page.waitForTimeout(800)
}

/** Pulls the handle of the sleep dial to and fro. */
async function pullDial(page, steps) {
  const box = await page.getByRole('slider', { name: 'Sleep' }).boundingBox()
  const at = (degrees) => [
    box.x + ((290 + 205 * Math.cos((degrees * Math.PI) / 180)) / 580) * box.width,
    box.y + ((272 - 205 * Math.sin((degrees * Math.PI) / 180)) / 284) * box.height,
  ]
  await page.mouse.move(...at(67))
  await page.mouse.down()
  for (let i = 0; i <= steps; i += 1) await page.mouse.move(...at(67 + 60 * Math.sin(i / 12)))
  await page.mouse.up()
  await page.waitForTimeout(300)
}

const ON_PARTS = {
  'tick a line and fold it away': async (page) => {
    await click(page, check(page, 'Deep work'))
    await page.waitForTimeout(1000)
  },
  'drag the sleep dial': (page) => pullDial(page, 90),
  'hold + to count': async (page) => {
    await page.mouse.move(...(await middle(button(page, 'More pages'))))
    await page.mouse.down()
    await page.waitForTimeout(1600)
    await page.mouse.up()
  },
  'dots of a number change': async (page) => {
    for (let i = 0; i < 6; i += 1) {
      await click(page, button(page, '+ glass'))
      await page.getByRole('button', { name: '+ glass' }).last().click()
      await page.waitForTimeout(150)
    }
  },
  'side sheet opens and closes': async (page) => {
    await click(page, button(page, 'Side sheet'))
    await page.waitForTimeout(500)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(300)
  },
  'message comes and goes': async (page) => {
    await click(page, button(page, 'Message with Undo'))
    await page.waitForTimeout(350)
    await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
    await page.waitForTimeout(350)
  },
  'cards lean towards the mouse': async (page) => {
    for (let i = 0; i <= 120; i += 1) await page.mouse.move(400 + i * 12, 480 + 260 * Math.sin(i / 14))
  },
  'change the color': async (page) => {
    for (const name of ['Gold', 'Violet', 'Phthalo green']) {
      await click(page, page.getByRole('radio', { name }))
      await page.waitForTimeout(500)
    }
  },
  celebrate: async (page) => {
    await click(page, button(page, 'Celebrate'))
    await page.waitForTimeout(900)
  },
  // From here on the parts page is left.
  'open a small page': async (page) => {
    await click(page, link(page, 'Notes'))
    await page.waitForTimeout(700)
  },
  'go back to the biggest page': async (page) => {
    await page.evaluate(() => history.back())
    await page.waitForTimeout(900)
  },
  'menu pill, back and forth': async (page) => {
    for (const name of ['Me', 'My week', 'Coaches', 'Tasks']) {
      await click(page, link(page, name))
      await page.waitForTimeout(170)
    }
    await page.waitForTimeout(500)
  },
}

const ON_TODAY = {
  // The line goes to Done, the others close the gap, and the rings, the score and what comes next change with it.
  'tick in the day list': async (page) => {
    await click(page, check(page, 'Gym'))
    await page.waitForTimeout(1100)
    await click(page, check(page, 'Call Mum'))
    await page.waitForTimeout(1100)
  },
  'go to another day and back': async (page) => {
    for (const name of [/^Saturday, 11/, /^Thursday, 9/, /^Friday, 10/]) {
      await click(page, day(page, name))
      await page.waitForTimeout(400)
    }
  },
  // The others make room, over the week it gets small, and let go it flies to its place.
  'drag a line': async (page) => {
    const [left, high] = await middle(page.getByRole('heading', { name: 'Anytime' }))
    const evening = await middle(page.getByRole('heading', { name: 'Evening' }))
    await dragLine(page, 'Evening close', [left + 200, high + 30], await middle(day(page, /^Tuesday, 7/)), [evening[0] + 200, evening[1] - 40])
    await page.mouse.up()
    await page.waitForTimeout(600)
  },
  // The card tilts and flies off, the next ones move up, and the rings and the score change with it.
  'swipe a quick task': async (page) => {
    await swipe(page, 220)
    await swipe(page, -220)
  },
  // The surface makes waves, bubbles go up, and the card, the rings and the score change with it. Then the mouse stirs it.
  'pour water': pourWater,
  // The times below the dial and the chip go along, and letting go saves the night.
  'drag the dial': async (page) => {
    await page.getByRole('slider', { name: 'Sleep' }).scrollIntoViewIfNeeded()
    await pullDial(page, 90)
  },
  // The number and the bar run while the button is held. Letting go saves it, and the last ten reach the goal.
  'count pages': async (page) => {
    await page.getByRole('button', { name: 'More pages' }).scrollIntoViewIfNeeded()
    await page.mouse.move(...(await middle(button(page, 'More pages'))))
    await page.mouse.down()
    await page.waitForTimeout(1200)
    await page.mouse.up()
    await click(page, button(page, '+ 10 pages'))
    await page.waitForTimeout(900)
  },
  // Rays fly out, the pill dims, the time turns into "Done", and the habits ring and the score change with it.
  'take a supplement': async (page) => {
    for (const name of ['Vitamin D', 'Magnesium']) {
      await supplement(page, name).scrollIntoViewIfNeeded()
      await click(page, supplement(page, name))
      await page.waitForTimeout(900)
    }
  },
}

const goOn = (page) => click(page, page.locator('.checkin-next'))

const ON_CHECK_INS = {
  // The old question fades, the new one comes from the side. The first one has the dial.
  'the next question, and back': async (page) => {
    for (let i = 0; i < 3; i += 1) {
      await goOn(page)
      await page.waitForTimeout(450)
    }
    for (let i = 0; i < 3; i += 1) {
      await click(page, button(page, 'Back'))
      await page.waitForTimeout(450)
    }
  },
  'a check-in closes and opens': async (page) => {
    await page.keyboard.press('Escape')
    await page.waitForTimeout(500)
    await click(page, button(page, 'Morning check-in'))
    await page.waitForTimeout(700)
  },
}

const AT_NIGHT = {
  // The day is saved, the rings fill, the number counts up, and rays burst out of it.
  'the score of the day': async (page) => {
    await goOn(page)
    await page.waitForTimeout(1800)
  },
}

/** Takes a card on Edit and pulls it down the list and up again. */
async function dragCard(page) {
  const row = (at) => middle(page.locator('.edit-rows [data-line]').nth(at))
  const [from, low, high] = [await row(2), await row(8), await row(0)]
  const at = [from[0] - 60, from[1]]
  await page.mouse.move(...at)
  await page.mouse.down()
  await glide(page, at, [at[0] + 30, low[1]], 60)
  await page.waitForTimeout(150)
  await glide(page, [at[0] + 30, low[1]], [at[0], high[1]], 60)
  await page.waitForTimeout(150)
}

const ON_EDIT = {
  // The other rows make room, and the small Today beside them slides along.
  'drag a card on Edit': async (page) => {
    await dragCard(page)
    await page.mouse.up()
    await page.waitForTimeout(600)
  },
  'hide and show cards on Edit': async (page) => {
    for (const at of [1, 3, 5, 3, 1]) {
      await click(page, page.locator('.edit-rows .switch').nth(at))
      await page.waitForTimeout(300)
    }
  },
}

/** A block of the week with 30 blocks, and a place in it. */
const block = (page, title) => page.locator('.week-block').filter({ hasText: title }).first()
async function blockSpot(page, title) {
  const box = await block(page, title).boundingBox()
  return [box.x + box.width * 0.4, box.y + 9]
}

/** Takes a block and pulls it through the whole week, over other blocks that make room, and up and down. */
async function dragBlock(page, title) {
  const from = await blockSpot(page, title)
  const { x, y, width, height } = await page.locator('.week-hours').boundingBox()
  const places = [
    [x + width * 0.9, y + height * 0.45],
    [x + width * 0.75, y + height * 0.3],
    [x + width * 0.2, y + height * 0.55],
    [x + width * 0.45, y + height * 0.3],
    from,
  ]
  await page.mouse.move(...from)
  await page.mouse.down()
  await page.waitForTimeout(160)
  let at = from
  for (const to of places) {
    await glide(page, at, to, 50)
    at = to
  }
}

const ON_WEEK = {
  // 30 blocks and 7 habits. The slot jumps along in steps, and the others make room.
  'drag a block through the week': async (page) => {
    await dragBlock(page, 'Gym')
    await page.mouse.move(...(await middle(block(page, 'Brunch'))), { steps: 20 })
    await page.mouse.up()
    await page.waitForTimeout(500)
  },
  'drag a block while the hours scroll': async (page) => {
    const from = await blockSpot(page, 'Bike ride')
    const { x, y, width, height } = await page.locator('.week-hours').boundingBox()
    await page.mouse.move(...from)
    await page.mouse.down()
    await page.waitForTimeout(160)
    await glide(page, from, [x + width * 0.6, y + height - 20], 40)
    await page.waitForTimeout(1200)
    await glide(page, [x + width * 0.6, y + height - 20], [x + width * 0.3, y + 15], 40)
    await page.waitForTimeout(1200)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await page.waitForTimeout(500)
  },
  'pull the lower edge of a block': async (page) => {
    const box = await block(page, 'Tidy up').boundingBox()
    const edge = [box.x + box.width / 2, box.y + box.height - 2]
    await page.mouse.move(...edge)
    await page.mouse.down()
    await glide(page, edge, [edge[0], edge[1] + 60], 30)
    await glide(page, [edge[0], edge[1] + 60], [edge[0], edge[1] - 300], 60)
    await page.mouse.up()
    await page.waitForTimeout(400)
  },
  'drag a task out of the tray into the week': async (page) => {
    const from = await middle(page.locator('.week-tray .week-chip').first())
    const { x, y, width, height } = await page.locator('.week-hours').boundingBox()
    const [over, to] = [
      [x + width * 0.3, y + height * 0.6],
      [x + width * 0.8, y + height * 0.4],
    ]
    await page.mouse.move(...from)
    await page.mouse.down()
    await page.waitForTimeout(160)
    await glide(page, from, over, 60)
    await glide(page, over, to, 50)
    await page.mouse.up()
    await page.waitForTimeout(500)
  },
  'the next week, and back': async (page) => {
    for (const name of ['Week after', 'Week before']) {
      await click(page, button(page, name))
      await page.waitForTimeout(500)
    }
  },
}

/** The small box in which the long list scrolls. */
const inList = (page) => middle(page.locator('.task-scroll').first())
/** Turns the wheel like a hand, some steps and then a rest. */
async function wheel(page, by, turns = 24) {
  await page.mouse.move(...(await inList(page)))
  for (let i = 0; i < turns; i += 1) {
    await page.mouse.wheel(0, by)
    await page.waitForTimeout(24)
  }
  await page.waitForTimeout(400)
}

/** The page is left before the first move, which opens it. A move that runs alone opens it by itself. */
async function onTasks(page) {
  if ((await page.locator('.task-scroll').count()) > 0) return
  await click(page, link(page, 'Tasks'))
  await page.waitForTimeout(1200)
}

const ON_TASKS = {
  // From another page, with 500 tasks in the inbox.
  'open 500 tasks': async (page) => {
    await click(page, link(page, 'Tasks'))
    await page.waitForTimeout(1200)
  },
  'scroll 500 tasks': async (page) => {
    await onTasks(page)
    await wheel(page, 240)
    await wheel(page, -240)
  },
  'another list and back': async (page) => {
    await onTasks(page)
    for (const name of [/^Coming up/, /^Done/, /^Inbox/]) {
      await click(page, page.getByRole('radio', { name }))
      await page.waitForTimeout(400)
    }
  },
  // It lights up, goes away, and the 500 others close the gap.
  'tick one of 500': async (page) => {
    await onTasks(page)
    await click(page, check(page, 'Buy milk'))
    await page.waitForTimeout(1000)
  },
  'drag a task onto a day': async (page) => {
    await onTasks(page)
    const from = await middle(page.locator('.task-list [data-line]').nth(2))
    const to = await middle(page.locator('.board-day').nth(16))
    await page.mouse.move(...from)
    await page.mouse.down()
    await glide(page, from, to, 60)
    await page.waitForTimeout(150)
    await page.mouse.up()
    await page.waitForTimeout(700)
  },
}

// A graphics card learns every kind of drawing once, and the browser keeps that for good. Here it starts empty.

async function warmParts(page) {
  await page.goto(`${DEMO}/parts`)
  await page.waitForTimeout(1900)
  await pullDial(page, 90)
  await click(page, check(page, 'Gym'))
  for (const name of ['Gold', 'Phthalo green']) {
    await click(page, page.getByRole('radio', { name }))
    await page.waitForTimeout(500)
  }
  for (const name of ['Celebrate', 'Message with Undo', 'Side sheet']) {
    await click(page, button(page, name))
    await page.waitForTimeout(300)
  }
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)
}

async function warmToday(page) {
  await page.goto(DEMO)
  await page.waitForTimeout(1900)
  await click(page, check(page, 'Read 20 pages'))
  await page.waitForTimeout(1200)
  await dragLine(page, 'Gym', await middle(day(page, /^Tuesday, 7/)))
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await page.waitForTimeout(500)
  await swipe(page, 220)
  // Only one glass. The first time the mouse goes over the card is measured, because there the page once stopped
  // for half a second: the light that follows the mouse was a kind of drawing the browser had not done yet.
  await page.getByRole('button', { name: 'Pour a glass' }).click()
  await page.waitForTimeout(1500)
  await page.locator('.page').evaluate((element) => element.scrollTo(0, 0))
  await page.getByRole('slider', { name: 'Sleep' }).scrollIntoViewIfNeeded()
  await pullDial(page, 90)
  await page.mouse.wheel(0, -2000)
  await page.waitForTimeout(700)
  // Two of them are taken already. This one is given back here, and taken again when it is measured.
  await supplement(page, 'Vitamin D').scrollIntoViewIfNeeded()
  await click(page, supplement(page, 'Vitamin D'))
  await page.waitForTimeout(900)
  await page.locator('.page').evaluate((element) => element.scrollTo(0, 0))
}

/** A planner of its own, with a morning that was not begun yet. The check-in opens by itself. */
async function warmMorning() {
  const page = await newPage('08:00')
  await page.addInitScript(() => localStorage.setItem('twin-fresh-morning', ''))
  await page.goto(DEMO)
  await page.locator('.checkin').waitFor()
  await page.waitForTimeout(1500)
  await ON_CHECK_INS['the next question, and back'](page)
  await ON_CHECK_INS['a check-in closes and opens'](page)
  return page
}

/** The evening check-in, one step before the score. Its rays and rings were drawn once already. */
async function warmEvening() {
  const page = await newPage('21:30')
  await page.goto(DEMO)
  await page.waitForTimeout(1900)
  await click(page, button(page, 'Close my day'))
  const last = page.locator('.score-step')
  while ((await last.count()) === 0) {
    await goOn(page)
    await page.waitForTimeout(400)
  }
  await page.waitForTimeout(1500)
  await click(page, button(page, 'Back'))
  await page.waitForTimeout(600)
  return page
}

async function warmEdit(page) {
  await page.goto(`${DEMO}/edit`)
  await page.waitForTimeout(1900)
  await dragCard(page)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await page.waitForTimeout(500)
}

async function warmWeek() {
  const page = await newPage('13:10')
  await page.addInitScript((twin) => localStorage.setItem('twin', twin), weekRows())
  await page.goto(`${DEMO}/week`)
  await page.waitForTimeout(1900)
  await dragBlock(page, 'Tidy up')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await page.waitForTimeout(500)
  return page
}

/** A planner of its own, with 500 tasks. */
async function warmTasks() {
  const page = await newPage('13:10')
  await putTasks(page, 500)
  await page.goto(`${DEMO}/tasks`)
  await page.waitForTimeout(1900)
  await wheel(page, 240, 6)
  await wheel(page, -240, 6)
  await ON_TASKS['drag a task onto a day'](page)
  await click(page, check(page, 'Water the plants'))
  await page.waitForTimeout(1000)
  await click(page, link(page, 'Notes'))
  await page.waitForTimeout(900)
  return page
}

/** Runs in the page: it is always this time on the day of the approved preview, so the same lines are open. */
const sameDay = (time) => {
  const Real = Date
  const shift = Real.parse(`2027-09-10T${time}:00`) - Real.now()
  window.Date = class extends Real {
    constructor(...all) {
      super(...(all.length > 0 ? all : [Real.now() + shift]))
    }
    static now() {
      return Real.now() + shift
    }
  }
}

/** Runs in the page: notes the time of every frame until `stop` is called. */
const startClock = () => {
  const times = []
  let running = true
  const tick = (time) => {
    times.push(time)
    if (running) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
  window.stopClock = () => {
    running = false
    return times.slice(1).map((time, i) => time - times[i])
  }
}

const server = spawn(process.execPath, [join(import.meta.dirname, 'serve.mjs')], { stdio: ['ignore', 'ignore', 'inherit'] })
// Is the port in use, it can't start. Then the numbers would be those of another copy of the project.
server.on('exit', (code) => {
  if (code) process.exit(1)
})
const browser = await chromium.launch({ channel: 'chromium', args: GPU })
/** Each one is a browser of its own, with a planner that was just made up. */
async function newPage(time) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 950 } })
  await page.addInitScript(sameDay, time)
  return page
}
let failed = 0

async function measure(page, name, move) {
  await page.waitForTimeout(150)
  await page.evaluate(startClock)
  await move(page)
  const frames = (await page.evaluate(() => window.stopClock())).toSorted((a, b) => a - b)
  const at = (share) => frames[Math.min(frames.length - 1, Math.floor(frames.length * share))]
  const good = frames.filter((frame) => frame <= LIMIT).length / frames.length
  const fine = good >= 0.95 && at(1) < WORST
  if (!fine) failed += 1
  console.log(
    `${fine ? 'ok ' : 'NO '} ${name.padEnd(30)} ${(good * 100).toFixed(1).padStart(5)}% in time   ` +
      `half ${at(0.5).toFixed(1)}  95% ${at(0.95).toFixed(1)}  slowest ${at(1).toFixed(1)} ms  (${frames.length} frames)`,
  )
}

try {
  const page = await newPage('13:10')
  for (const [warmUp, all] of [
    [warmParts, ON_PARTS],
    [warmToday, ON_TODAY],
    [warmMorning, ON_CHECK_INS],
    [warmEvening, AT_NIGHT],
    [warmEdit, ON_EDIT],
    [warmWeek, ON_WEEK],
    [warmTasks, ON_TASKS],
  ]) {
    const moves = Object.entries(all).filter(([name]) => !only || name.includes(only) || (only === 'tasks' && all === ON_TASKS))
    if (moves.length === 0) continue
    const own = (await warmUp(page)) ?? page
    await own.bringToFront()
    for (const [name, move] of moves) await measure(own, name, move)
  }
  const card = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl')
    return gl?.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)
  })
  console.log(`\nDrawn by: ${card}`)
} finally {
  await browser.close()
  server.kill()
}
process.exitCode = failed ? 1 : 0
