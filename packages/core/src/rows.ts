import type { ColorKey } from './look.ts'
import type { Day, Weekday } from './time.ts'

/** A moment as text, always in the form "2027-03-10T08:00:00.000Z", so equal moments are equal texts. */
export type Moment = string

export type JsonObject = { readonly [name: string]: unknown }

export type Timing = 'fixed' | 'flexible' | 'anytime'

interface Own {
  id: string
  user_id: string
  created_at: Moment
  /** The server decides this one, and it is more exact than a `Moment`. Empty as long as a row was never saved. */
  updated_at: string
}

/**
 * What a row of each table looks like. The names are the ones of the database, so nothing is translated on the way.
 * supabase/tests/rows.test.ts compares all of this with the real migrations.
 */
export interface Rows {
  profiles: Own & {
    name: string
    timezone: string
    /** Times are minutes since midnight. */
    day_start: number
    evening_at: number
    week_start: Weekday
    color: ColorKey
    sound: boolean
    less_motion: boolean
    clock_24h: boolean
    ai_on: boolean
    ai_may_read_notes: boolean
  }
  areas: Own & { key: string; name: string; icon: string; sort: number }
  metrics: Own & {
    key: string
    name: string
    unit: string
    /** sum: glasses of water. last: hours of sleep. check: yes or no. */
    adds: 'sum' | 'last' | 'check'
  }
  metric_targets: Own & { metric_id: string; from_day: Day; value: number; value_to: number | null }
  logs: Own & {
    metric_id: string
    day: Day
    at: Moment
    value: number
    /** Sleep: when it began and when it ended. */
    meta: { readonly from?: number; readonly to?: number }
    source: 'tap' | 'text' | 'check_in' | 'timer' | 'item' | 'ai'
    source_id: string | null
    deleted_at: Moment | null
  }
  projects: Own & {
    name: string
    icon: string
    area_id: string | null
    status: 'active' | 'paused' | 'done'
    sort: number
    deleted_at: Moment | null
  }
  habits: Own & {
    name: string
    icon: string
    area_id: string | null
    metric_id: string
    kind: 'build' | 'quit'
    card: 'sleep' | 'food' | 'move' | 'supplements' | 'people' | 'calm' | null
    weekdays: readonly Weekday[] | null
    times_per_week: number | null
    at_min: number | null
    amount: number | null
    dose: string | null
    look: JsonObject
    start_day: Day
    end_day: Day | null
    sort: number
    deleted_at: Moment | null
  }
  items: Own & {
    title: string
    note: string
    area_id: string | null
    project_id: string | null
    habit_id: string | null
    /** Ticking it logs this metric: `amount` of it, or for minutes the length of the item. */
    metric_id: string | null
    amount: number | null
    parent_id: string | null
    /** Empty: a quick task, or a task of a project without a day. */
    day: Day | null
    start_min: number | null
    length_min: number | null
    timing: Timing
    /** For a flexible item: between which times it may lie. */
    window_from: number | null
    window_to: number | null
    due_day: Day | null
    snoozed_until: Day | null
    repeat: JsonObject | null
    sort: number
    status: 'open' | 'done' | 'dropped'
    done_at: Moment | null
    deleted_at: Moment | null
  }
  item_days: Own & {
    item_id: string
    day: Day
    status: 'open' | 'done' | 'skipped'
    moved_to: Day | null
    start_min: number | null
    length_min: number | null
    done_at: Moment | null
  }
  days: Own & {
    day: Day
    top3: readonly string[]
    good_thing: string
    journal: string
    morning_at: Moment | null
    morning_skipped: boolean
    evening_at: Moment | null
    evening_skipped: boolean
    score: number | null
    facts: JsonObject | null
    sealed_at: Moment | null
  }
  cards: Own & { key: string; visible: boolean; sort: number; size: 'small' | 'wide'; settings: JsonObject }
  notes: Own & {
    title: string
    /** The text with its headings and lists, the way the editor keeps it. Nothing written yet: {}. */
    body: JsonObject
    /** The words of `body` alone, for the search and for previews. */
    plain: string
    pinned: boolean
    /** The life day it is linked to. */
    day: Day | null
    /** When its words were last changed. */
    edited_at: Moment
    deleted_at: Moment | null
  }
  focus_presets: Own & { name: string; work_min: number; break_min: number; sort: number; deleted_at: Moment | null }
  focus_sessions: Own & {
    item_id: string | null
    work_min: number
    break_min: number
    started_at: Moment
    /** When the work is over and the break begins. A pause moves it. */
    ends_at: Moment
    /** Since when it waits. */
    paused_at: Moment | null
    /** When the owner ended it by hand: the work before its time, or the break. */
    stopped_at: Moment | null
    deleted_at: Moment | null
  }
  client_errors: Own & { at: Moment; message: string; stack: string; place: string; version: string }
}

export type Table = keyof Rows
export type Row = Rows[Table]
export type Profile = Rows['profiles']
export type Metric = Rows['metrics']
export type Log = Rows['logs']
export type Item = Rows['items']
export type Project = Rows['projects']
export type Note = Rows['notes']
export type FocusPreset = Rows['focus_presets']
export type FocusSession = Rows['focus_sessions']

const OWN: Own = { id: '', user_id: '', created_at: '', updated_at: '' }

/** A row with the start values of the database. It gives the names of all columns, and every new row starts as a copy. */
export const BLANK: { readonly [T in Table]: Rows[T] } = {
  profiles: {
    ...OWN,
    name: '',
    timezone: 'UTC',
    day_start: 240,
    evening_at: 1260,
    week_start: 1,
    color: 'phthalo',
    sound: true,
    less_motion: false,
    clock_24h: true,
    ai_on: false,
    ai_may_read_notes: false,
  },
  areas: { ...OWN, key: '', name: '', icon: '', sort: 0 },
  metrics: { ...OWN, key: '', name: '', unit: '', adds: 'sum' },
  metric_targets: { ...OWN, metric_id: '', from_day: '', value: 0, value_to: null },
  logs: { ...OWN, metric_id: '', day: '', at: '', value: 0, meta: {}, source: 'tap', source_id: null, deleted_at: null },
  projects: { ...OWN, name: '', icon: '', area_id: null, status: 'active', sort: 0, deleted_at: null },
  habits: {
    ...OWN,
    name: '',
    icon: '',
    area_id: null,
    metric_id: '',
    kind: 'build',
    card: null,
    weekdays: null,
    times_per_week: null,
    at_min: null,
    amount: null,
    dose: null,
    look: {},
    start_day: '',
    end_day: null,
    sort: 0,
    deleted_at: null,
  },
  items: {
    ...OWN,
    title: '',
    note: '',
    area_id: null,
    project_id: null,
    habit_id: null,
    metric_id: null,
    amount: null,
    parent_id: null,
    day: null,
    start_min: null,
    length_min: null,
    timing: 'anytime',
    window_from: null,
    window_to: null,
    due_day: null,
    snoozed_until: null,
    repeat: null,
    sort: 0,
    status: 'open',
    done_at: null,
    deleted_at: null,
  },
  item_days: {
    ...OWN,
    item_id: '',
    day: '',
    status: 'open',
    moved_to: null,
    start_min: null,
    length_min: null,
    done_at: null,
  },
  days: {
    ...OWN,
    day: '',
    top3: [],
    good_thing: '',
    journal: '',
    morning_at: null,
    morning_skipped: false,
    evening_at: null,
    evening_skipped: false,
    score: null,
    facts: null,
    sealed_at: null,
  },
  cards: { ...OWN, key: '', visible: true, sort: 0, size: 'small', settings: {} },
  notes: { ...OWN, title: '', body: {}, plain: '', pinned: false, day: null, edited_at: '', deleted_at: null },
  focus_presets: { ...OWN, name: '', work_min: 25, break_min: 5, sort: 0, deleted_at: null },
  focus_sessions: {
    ...OWN,
    item_id: null,
    work_min: 25,
    break_min: 5,
    started_at: '',
    ends_at: '',
    paused_at: null,
    stopped_at: null,
    deleted_at: null,
  },
  client_errors: { ...OWN, at: '', message: '', stack: '', place: '', version: '' },
}

export const TABLES = Object.keys(BLANK) as Table[]
