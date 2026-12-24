// Are the moves smooth? Runs every move with a real mouse and measures each frame: `pnpm frames`.
// It needs a real graphics card, so it runs on the laptop and not on GitHub.
// Limits from docs/DESIGN.md: 95% of the frames under 16.7 ms, and always a reaction within 100 ms.
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { chromium } from '@playwright/test'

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

const MOVES = {
  'open a small page': async (page) => {
    await click(page, link(page, 'Edit'))
    await page.waitForTimeout(700)
  },
  'open the biggest page': async (page) => {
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
  'tick a line and fold it away': async (page) => {
    await click(page, page.getByRole('checkbox', { name: 'Deep work' }))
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
}

/** A graphics card learns every kind of drawing once, and the browser keeps that for good. Here it starts empty. */
async function warmUp(page) {
  await page.goto('http://localhost:4173/parts')
  await page.waitForTimeout(800)
  await pullDial(page, 25)
  await click(page, page.getByRole('checkbox', { name: 'Gym' }))
  for (const name of ['Gold', 'Phthalo green']) {
    await click(page, page.getByRole('radio', { name }))
    await page.waitForTimeout(500)
  }
  for (const name of ['Celebrate', 'Message with Undo', 'Side sheet']) {
    await click(page, button(page, name))
    await page.waitForTimeout(300)
  }
  await page.keyboard.press('Escape')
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

const server = spawn(process.execPath, [join(import.meta.dirname, 'serve.mjs')], { stdio: 'ignore' })
const browser = await chromium.launch({ channel: 'chromium', args: GPU })
const page = await browser.newPage({ viewport: { width: 1920, height: 950 } })
let failed = 0
try {
  await warmUp(page)
  for (const [name, move] of Object.entries(MOVES)) {
    if (only && !name.includes(only)) continue
    await page.goto('http://localhost:4173/parts')
    if (name === 'open the biggest page') await click(page, link(page, 'Me'))
    await page.waitForTimeout(1900)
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
