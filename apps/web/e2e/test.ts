import { expect, test as plain } from '@playwright/test'

/**
 * After a reload, the made-up clock of Playwright runs ahead by all the time since the test began. Animations are timed
 * by the browser itself, so each one would wait that long before it starts. This lets both begin at the same moment.
 */
function sameStart() {
  const real = performance
  let shown = real
  Object.defineProperty(window, 'performance', {
    configurable: true,
    get: () => shown,
    set(made: Performance) {
      const ask = made.now.bind(made)
      let ahead: number | undefined
      made.now = () => {
        ahead ??= ask() - real.now()
        return ask() - ahead
      }
      shown = made
    },
  })
}

/** The `test` of all browser tests. Each one also fails when any page it opened throws an error that nobody catches. */
export const test = plain.extend<{ noErrors: undefined }>({
  noErrors: [
    async ({ context }, run) => {
      const errors: string[] = []
      context.on('weberror', (event) => {
        const { message, stack } = event.error()
        // Harmless: something changed its size twice within one frame. Only Safari reports it as an error.
        if (!message.includes('ResizeObserver loop')) errors.push(stack || message)
      })
      await context.addInitScript(sameStart)
      await run(undefined)
      expect(errors).toEqual([])
    },
    { auto: true },
  ],
})
