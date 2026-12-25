import { expect, test as plain } from '@playwright/test'

/** The `test` of all browser tests. Each one also fails when any page it opened throws an error that nobody catches. */
export const test = plain.extend<{ noErrors: undefined }>({
  noErrors: [
    async ({ context }, run) => {
      const errors: (string | undefined)[] = []
      context.on('weberror', (event) => errors.push(event.error().stack))
      await run(undefined)
      expect(errors).toEqual([])
    },
    { auto: true },
  ],
})
