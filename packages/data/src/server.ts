import type { Change, Row, Table } from '@lifemaxxing/core'

export interface Found {
  readonly table: Table
  readonly row: Row
}

/** For each table: only rows that changed at this moment or later. A table that is missing is loaded completely. */
export type Since = Partial<Record<Table, string>>

/** All that saving needs from a server. The real one and its twin for tests both have exactly this. */
export interface Server {
  load: (since: Since) => Promise<Found[]>
  /**
   * Saves the changes of one step, and gives back their rows as they are on the server now.
   * Sending the same step twice does no harm.
   */
  save: (changes: readonly Change[]) => Promise<Found[]>
}

/** The server got it and says no, so trying again is no use. Every other error means: try again later. */
export class Refused extends Error {
  override name = 'Refused'
  /** The code of the database, like 23514 for a value that is not allowed. */
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

/** Zero rows came back: the row is gone, was never there, or belongs to someone else. */
export const NOT_THERE = 'not-there'
