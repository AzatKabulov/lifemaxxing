// What a line is called, compared with the name of a habit.

const PAGES = /\s*\b\d+ pages?\b/i

export const sameTitle = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase()

/** "Read 20 pages" is about "Read". The number stands in the words of a line, but a habit has its goal for that. */
export const isAbout = (title: string, name: string): boolean => sameTitle(title, name) || sameTitle(title.replace(PAGES, '').trim(), name)
