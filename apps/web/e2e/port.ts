/** Several copies of the project can run their tests at the same time. Each one takes two ports, this one and the next. */
export const PORT = Number(process.env.E2E_PORT ?? 4173)
export const DEMO = `http://localhost:${PORT}`
export const LOGIN = `http://localhost:${PORT + 1}`
