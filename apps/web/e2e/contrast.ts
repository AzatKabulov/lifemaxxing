import type { Locator, Page } from '@playwright/test'

export interface Weak {
  text: string
  contrast: number
}

interface Piece {
  text: string
  color: string
  opacity: number
  x: number
  y: number
  width: number
  height: number
}

/** Runs in the page: every piece of text you can see, with its place and color. */
function findText(): Piece[] {
  const pieces: Piece[] = []
  // It lies on top of the page for a few seconds, and nobody reads what is under it.
  const message = document.querySelector('.message')
  const add = (element: Element, text: string, color: string, boxes: Iterable<DOMRect>) => {
    const over = message?.contains(element) ? undefined : message?.getBoundingClientRect()
    let opacity = 1
    // What is scrolled out of sight lies behind other things.
    const seen = { left: 0, top: 0, right: Infinity, bottom: Infinity }
    for (let up: Element | null = element; up; up = up.parentElement) {
      const style = getComputedStyle(up)
      if (style.visibility === 'hidden' || style.display === 'none') return
      opacity *= Number(style.opacity)
      // A drawing hides what is outside of it, but its words are always inside.
      if (style.overflowY === 'visible' || up instanceof SVGElement) continue
      const { left, top, right, bottom } = up.getBoundingClientRect()
      seen.left = Math.max(seen.left, left)
      seen.top = Math.max(seen.top, top)
      seen.right = Math.min(seen.right, right)
      seen.bottom = Math.min(seen.bottom, bottom)
    }
    for (const box of boxes) {
      const [x, y] = [Math.max(box.left, seen.left), Math.max(box.top, seen.top)]
      const [width, height] = [Math.min(box.right, seen.right) - x, Math.min(box.bottom, seen.bottom) - y]
      if (width < 2 || height < 2) continue
      if (over && x < over.right && x + width > over.left && y < over.bottom && y + height > over.top) continue
      pieces.push({ text, color, opacity, x, y, width, height })
    }
  }
  // The white pill is a copy on top of a list, and only a cut-out of it shows (parts/usePicked.ts).
  // oxlint-disable-next-line unicorn/consistent-function-scoping -- this whole function runs in the page
  const cutOut = (copy: Element) => {
    const box = copy.getBoundingClientRect()
    const [top, right, bottom, left] = getComputedStyle(copy).clipPath.match(/[\d.]+(?=px)/g)?.map(Number) ?? []
    return { left: box.left + left!, right: box.right - right!, top: box.top + top!, bottom: box.bottom - bottom! }
  }
  const inside = (element: Element, copy: Element) => {
    const box = element.getBoundingClientRect()
    const cut = cutOut(copy)
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
    return x > cut.left && x < cut.right && y > cut.top && y < cut.bottom
  }
  const covered = (element: Element) => {
    const copy = element.closest('.picked')
    if (copy) return !inside(element, copy)
    const above = element.closest('[data-key]')?.parentElement?.querySelector(':scope > .picked')
    return Boolean(above && inside(element, above))
  }

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent?.trim()
    const element = node.parentElement
    // A control that is switched off is allowed to be faint, and so is everything behind an open sheet.
    // Words only for screen readers can't be seen at all.
    const skipped = 'script, style, .sr-only, :disabled, [aria-disabled="true"], [hidden], [inert]'
    if (!text || !element || element.closest(skipped) || covered(element)) continue
    const range = document.createRange()
    range.selectNodeContents(node)
    const style = getComputedStyle(element)
    add(element, text, element instanceof SVGElement ? style.fill : style.color, range.getClientRects())
  }
  for (const field of document.querySelectorAll('input, textarea')) {
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) || field.closest('[inert], [aria-disabled="true"]')) continue
    // A checkbox has the value "on", but it shows no words.
    if ((!field.value && !field.placeholder) || field.type === 'checkbox') continue
    const color = getComputedStyle(field, field.value ? undefined : '::placeholder').color
    const { paddingLeft, paddingTop, lineHeight, fontSize } = getComputedStyle(field)
    const [side, top] = [Number.parseFloat(paddingLeft), Number.parseFloat(paddingTop)]
    const { x, y, width, height } = field.getBoundingClientRect()
    // The words of a field with one line stand in its middle. The line around the field is not behind them.
    const inner = height - 2 * top
    const line = Number.parseFloat(lineHeight) || Number.parseFloat(fontSize) * 1.3
    const tall = field instanceof HTMLInputElement ? Math.min(inner, line) : inner
    add(field, field.value || field.placeholder, color, [new DOMRect(x + side, y + top + (inner - tall) / 2, width - 2 * side, tall)])
  }
  return pieces
}

/** Runs in the page: compares each text color with the picture behind the text, pixel by pixel. */
async function measure({ picture, pieces }: { picture: string; pieces: Piece[] }): Promise<Weak[]> {
  const image = new Image()
  image.src = `data:image/png;base64,${picture}`
  await image.decode()
  const canvas = new OffscreenCanvas(image.width, image.height)
  const pen = canvas.getContext('2d', { willReadFrequently: true })!
  pen.drawImage(image, 0, 0)

  // The browser turns any color, also color-mix(), into red, green, blue and see-through.
  const paint = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!
  const parse = (color: string) => {
    paint.clearRect(0, 0, 1, 1)
    paint.fillStyle = color
    paint.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = paint.getImageData(0, 0, 1, 1).data
    return { rgb: [r!, g!, b!] as const, alpha: a! / 255 }
  }
  // oxlint-disable-next-line unicorn/consistent-function-scoping -- this whole function runs in the page
  const linear = (value: number) => (value <= 10.31 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4)
  const light = (r: number, g: number, b: number) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)

  const weak: Weak[] = []
  for (const { text, color, opacity, ...box } of pieces) {
    const x = Math.max(0, Math.floor(box.x))
    const y = Math.max(0, Math.floor(box.y))
    const width = Math.min(image.width, Math.ceil(box.x + box.width)) - x
    const height = Math.min(image.height, Math.ceil(box.y + box.height)) - y
    if (width < 1 || height < 1) continue
    const { rgb, alpha } = parse(color)
    const strength = alpha * opacity
    const { data } = pen.getImageData(x, y, width, height)
    const found: number[] = []
    for (let i = 0; i < data.length; i += 4 * 3) {
      const behind = [data[i]!, data[i + 1]!, data[i + 2]!] as const
      const front = rgb.map((value, j) => value * strength + behind[j]! * (1 - strength)) as [number, number, number]
      const [a, b] = [light(...front), light(...behind)]
      found.push((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05))
    }
    // The weakest 2% are single grains of the background and the edges of a box.
    found.sort((a, b) => a - b)
    const contrast = found[Math.floor(found.length * 0.02)]!
    if (contrast < 4.5) weak.push({ text, contrast: Math.round(contrast * 100) / 100 })
  }
  return weak
}

/** All text with less contrast than 4.5 to 1, measured on what is really drawn. `only` looks at one part of the page. */
export async function weakText(page: Page, only?: Locator): Promise<Weak[]> {
  const pieces = await page.evaluate(findText)
  const box = (await only?.boundingBox()) ?? null
  // Whole pixels, so the picture is cut and not resized.
  const clip = box && { x: Math.floor(box.x), y: Math.floor(box.y), width: Math.floor(box.width), height: Math.floor(box.height) }
  const hide = await page.addStyleTag({
    content: `*, *::before, *::after, ::placeholder { color: transparent !important; text-decoration-color: transparent !important; }
      svg text { fill: transparent !important; } *, *::before, *::after { transition: none !important; }`,
  })
  const picture = (await page.screenshot(clip ? { clip } : {})).toString('base64')
  await hide.evaluate((style) => (style as HTMLStyleElement).remove())
  for (const piece of pieces) {
    piece.x -= clip?.x ?? 0
    piece.y -= clip?.y ?? 0
  }
  return page.evaluate(measure, { picture, pieces })
}
