import { describe, expect, test } from 'vitest'
import { addItem, changeProfile } from './actions.ts'
import { undo, type World } from './changes.ts'
import { addBigThing, bigThingsOf } from './checkins.ts'
import { readUntil } from './every.ts'
import { itemsOn } from './lines.ts'
import { repeatOf, seriesIn } from './repeat.ts'
import { after, startedWorld } from './testing.ts'
import { addDays } from './time.ts'
import { ruleWords, understand } from './typing.ts'

// Wednesday, 10 March 2027, 09:00. The lines are what is shown while typing, before anything is added.
const TODAY = '2027-03-10'
const understood = (text: string, world: World = startedWorld(), day = TODAY) => understand(world, { text, day })
const read = (text: string, world?: World, day?: string) => understood(text, world, day).lines
const problem = (text: string, world?: World) => understood(text, world).problem
const typed = (text: string, world: World = startedWorld(), day = TODAY) => after(world, understand(world, { text, day }).changes)
/** The next days on which it stands, as "03-12". */
const days = (text: string, count: number) => {
  const { rows } = typed(text)
  return Array.from({ length: 800 }, (_, i) => addDays(TODAY, i))
    .filter((day) => itemsOn(rows, day).length > 0)
    .slice(0, count)
    .map((day) => day.slice(5))
}

describe('how often', () => {
  test.each([
    ['gym every mon wed fri 18:00', 'Gym, every Mon, Wed and Fri 18:00, 60 min workout'],
    ['gym every mon, wed and fri 18:00', 'Gym, every Mon, Wed and Fri 18:00, 60 min workout'],
    ['every mon, wed, fri gym 18:00', 'Gym, every Mon, Wed and Fri 18:00, 60 min workout'],
    ['gym mon wed fri 18:00 every week', 'Gym, every Mon, Wed and Fri 18:00, 60 min workout'],
    ['tidy up every day', 'Tidy up, every day'],
    ['tidy up each day', 'Tidy up, every day'],
    ['tidy up daily', 'Tidy up, every day'],
    ['tidy up daily at 20:00', 'Tidy up, every day 20:00'],
    ['tidy up every other day', 'Tidy up, every 2 days'],
    ['tidy up every 3 days', 'Tidy up, every 3 days'],
    ['tidy up every three days', 'Tidy up, every 3 days'],
    ['tidy up every third day', 'Tidy up, every 3 days'],
    ['tidy up every week', 'Tidy up, every Wed'],
    ['tidy up weekly', 'Tidy up, every Wed'],
    ['tidy up once a week', 'Tidy up, every Wed'],
    ['tidy up every 2 weeks', 'Tidy up, every 2 weeks on Wed'],
    ['tidy up every fortnight', 'Tidy up, every 2 weeks on Wed'],
    ['tidy up every weekday 18:00', 'Tidy up, every weekday 18:00'],
    ['tidy up weekdays 18:00', 'Tidy up, every weekday 18:00'],
    ['weekdays tidy up', 'Tidy up, every weekday'],
    ['plan weekends away', 'Plan weekends away, today'],
    ['buy a weekdays planner', 'Buy a weekdays planner, today'],
    ['tidy up every month', 'Tidy up, every month on the 10th'],
    ['tidy up every quarter', 'Tidy up, every 3 months on the 10th'],
    ['tidy up every year', 'Tidy up, every year on 10 March'],
    ['tidy up every wednesday', 'Tidy up, every Wed'],
    ['tidy up wednesdays 18:00', 'Tidy up, every Wed 18:00'],
    ['tidy up every wednesday evening', 'Tidy up, every Wed 18:00, flexible'],
    ['tidy up every evening', 'Tidy up, every day 18:00, flexible'],
    ['tidy up every day in the evening', 'Tidy up, every day 18:00, flexible'],
    ['tidy up every night at 11', 'Tidy up, every day 23:00'],
    ['tidy up everyday 18:00', 'Tidy up, every day 18:00'],
    ['tidy up every single day', 'Tidy up, every day'],
    ['tidy up nightly', 'Tidy up, every day 18:00, flexible'],
    ['tidy up mon-fri every week', 'Tidy up, every weekday'],
    ['tidy up every monday to friday', 'Tidy up, every weekday'],
    ['french every week day', 'French, every weekday'],
  ])('%s', (text, line) => expect(read(text)).toEqual([line]))
})

describe('from when', () => {
  test.each([
    ['gym every mon wed fri 7am', 'Gym, every Mon, Wed and Fri 07:00, 60 min workout, from Fri 12 Mar'],
    ['tidy up every day 7am', 'Tidy up, every day 07:00, from tomorrow'],
    ['tidy up every saturday', 'Tidy up, every Sat, from Sat 13 Mar'],
    ['tidy up on weekends', 'Tidy up, every Sat and Sun, from Sat 13 Mar'],
    ['tidy up every other saturday', 'Tidy up, every 2 weeks on Sat, from Sat 13 Mar'],
    ['tidy up every second friday', 'Tidy up, every 2 weeks on Fri, from Fri 12 Mar'],
    ['tidy up friday every 2 weeks', 'Tidy up, every 2 weeks on Fri, from Fri 12 Mar'],
    ['tidy up fridays every 2 weeks', 'Tidy up, every 2 weeks on Fri, from Fri 12 Mar'],
    ['tidy up every 2 weeks on mon and thu', 'Tidy up, every 2 weeks on Mon and Thu, from tomorrow'],
    ['pay rent every month on the 1st', 'Pay rent, every month on the 1st, from Thu 1 Apr'],
    ['pay rent every 1st', 'Pay rent, every month on the 1st, from Thu 1 Apr'],
    ['pay rent on the 1st of every month', 'Pay rent, every month on the 1st, from Thu 1 Apr'],
    ['pay rent monthly on the 15th', 'Pay rent, every month on the 15th, from Mon 15 Mar'],
    ['pay rent 1 april every month', 'Pay rent, every month on the 1st, from Thu 1 Apr'],
    ['pay rent on the last day of every month', 'Pay rent, every month on the last day, from Wed 31 Mar'],
    ['pay rent every month on the last day', 'Pay rent, every month on the last day, from Wed 31 Mar'],
    ["mum's birthday 5 june every year", "Mum's birthday, every year on 5 June, from Sat 5 Jun"],
    ["mum's birthday every 5 june", "Mum's birthday, every year on 5 June, from Sat 5 Jun"],
    ["mum's birthday every year on june 5", "Mum's birthday, every year on 5 June, from Sat 5 Jun"],
    ['tidy up every day starting tomorrow', 'Tidy up, every day, from tomorrow'],
    ['tidy up every day from 1 april', 'Tidy up, every day, from Thu 1 Apr'],
    ['tidy up every monday from april', 'Tidy up, every Mon, from Mon 5 Apr'],
    ['tidy up mon wed fri starting 1 april', 'Tidy up, every Mon, Wed and Fri, from Fri 2 Apr'],
    ['tidy up every day starting next week', 'Tidy up, every day, from Mon 15 Mar'],
    ['pay rent at the end of every month', 'Pay rent, every month on the last day, from Wed 31 Mar'],
  ])('%s', (text, line) => expect(read(text)).toEqual([line]))

  test('on a day that is open it begins there, but never on one that is over', () => {
    expect(read('tidy up every day', undefined, '2027-03-14')).toEqual(['Tidy up, every day, from Sun 14 Mar'])
    expect(read('tidy up every day', undefined, '2027-03-01')).toEqual(['Tidy up, every day'])
  })
})

describe('until when', () => {
  test.each([
    ['gym mon wed fri 7am until june', 'Gym, every Mon, Wed and Fri 07:00, 60 min workout, from Fri 12 Mar until Mon 31 May'],
    ['gym mon, wed, fri 7am, until june', 'Gym, every Mon, Wed and Fri 07:00, 60 min workout, from Fri 12 Mar until Mon 31 May'],
    ['tidy up every day until 5 june', 'Tidy up, every day, until Sat 5 Jun'],
    ['tidy up every day until june 5', 'Tidy up, every day, until Sat 5 Jun'],
    ['tidy up every day till the end of june', 'Tidy up, every day, until Wed 30 Jun'],
    ['tidy up every day until the end of the month', 'Tidy up, every day, until Wed 31 Mar'],
    ['tidy up every day until the end of the year', 'Tidy up, every day, until Fri 31 Dec'],
    ['tidy up every day until 2028', 'Tidy up, every day, until Fri 31 Dec'],
    ['tidy up every day until february', 'Tidy up, every day, until Mon 31 Jan 2028'],
    ['tidy up every day until friday', 'Tidy up, every day, until Fri 12 Mar'],
    ['tidy up every day until 1 march', 'Tidy up, every day, until Wed 1 Mar 2028'],
    ['tidy up every day until 1 february 2029', 'Tidy up, every day, until Thu 1 Feb 2029'],
    ['tidy up every day for 3 weeks', 'Tidy up, every day, until Tue 30 Mar'],
    ['tidy up every day for a month', 'Tidy up, every day, until Fri 9 Apr'],
    ['tidy up every day 10 times', 'Tidy up, every day, until Fri 19 Mar'],
    ['tidy up every saturday 3x', 'Tidy up, every Sat, from Sat 13 Mar until Sat 27 Mar'],
    ['tidy up every day from 1 april until the end of june', 'Tidy up, every day, from Thu 1 Apr until Wed 30 Jun'],
    ['tidy up mon wed fri from 1 april until june', 'Tidy up, every Mon, Wed and Fri, from Fri 2 Apr until Mon 31 May'],
    ['tidy up every day this week', 'Tidy up, every day, until Sun 14 Mar'],
    ['tidy up every day next week', 'Tidy up, every day, from Mon 15 Mar until Sun 21 Mar'],
    ['tidy up every day in june', 'Tidy up, every day, from Tue 1 Jun until Wed 30 Jun'],
    ['tidy up every day in march', 'Tidy up, every day, until Wed 31 Mar'],
    ['tidy up every day for the rest of the month', 'Tidy up, every day, until Wed 31 Mar'],
  ])('%s', (text, line) => expect(read(text)).toEqual([line]))

  test('an hour is still an hour', () => {
    expect(read('tidy up every day until 12:00')).toEqual(['Tidy up, every day 08:00, flexible'])
    expect(read('tidy up every day 30 min')).toEqual(['Tidy up, every day, 30 min'])
  })
})

describe('the last day in a field of its own', () => {
  test.each([
    ['June', '2027-05-31'],
    ['until 5 june', '2027-06-05'],
    ['Mon 31 May', '2027-05-31'],
    ['Mon 31 Jan 2028', '2028-01-31'],
    ['friday', '2027-03-12'],
    ['today', TODAY],
    ['end of june', '2027-06-30'],
    ['', null],
    ['soon', null],
    ['31', null],
    ['1 march 2026', null],
  ])('%s', (text, day) => expect(readUntil(text, TODAY)).toBe(day))
})

describe('what is added', () => {
  test('can be said again from its row', () => {
    const { rows, ...rest } = typed('gym every mon wed fri 7am until june')
    expect(ruleWords({ ...rest, rows }, seriesIn(rows)[0]!)).toBe('every Mon, Wed and Fri 07:00, until Mon 31 May')
  })

  test('stands on these days', () => {
    expect(days('gym every mon wed fri 7am', 4)).toEqual(['03-12', '03-15', '03-17', '03-19'])
    expect(days('gym every 2 weeks on mon and thu', 5)).toEqual(['03-11', '03-22', '03-25', '04-05', '04-08'])
    expect(days('pay rent on the last day of every month', 3)).toEqual(['03-31', '04-30', '05-31'])
    expect(days('gym mon wed until 22 march', 9)).toEqual(['03-10', '03-15', '03-17', '03-22'])
    expect(days('gym every day 3 times', 9)).toEqual(['03-10', '03-11', '03-12'])
  })

  test('is one row, and one step for Undo', () => {
    const { changes } = understood('gym every mon wed fri 7am until june')
    expect(changes).toHaveLength(1)
    const world = typed('gym every mon wed fri 7am until june')
    expect(repeatOf(seriesIn(world.rows)[0]!)).toEqual({ every: 'week', step: 1, weekdays: [1, 3, 5], until: '2027-05-31' })
    expect(seriesIn(after(world, undo(world, changes)).rows)).toEqual([])
  })

  test('several things are still several things', () => {
    expect(read('gym every mon 18:00, buy milk, read every day')).toEqual([
      'Gym, every Mon 18:00, 60 min workout, from Mon 15 Mar',
      'Buy milk, today',
      'Read, every day',
    ])
  })

  test('as a big thing it is the one of that day', () => {
    const start = startedWorld()
    const world = after(start, addBigThing(start, { day: TODAY, text: 'tidy up every day' }))
    expect(bigThingsOf(world.rows, TODAY).map(({ title, day }) => [title, day])).toEqual([['Tidy up', TODAY]])
    expect(itemsOn(world.rows, TODAY)).toHaveLength(1)
    expect(itemsOn(world.rows, addDays(TODAY, 1))).toHaveLength(1)
  })

  test('the owner reads the clock their way', () => {
    const start = startedWorld()
    const casual = after(start, changeProfile(start, { clock_24h: false }))
    expect(read('tidy up every day at 6pm', casual)).toEqual(['Tidy up, every day 6:00 pm'])
  })
})

describe('days without "every"', () => {
  test('from one day to another is every day between them', () => {
    expect(read('gym mon-fri 18:00')).toHaveLength(5)
    expect(read('gym thursday to saturday')).toHaveLength(3)
    expect(read('finish the text until friday')).toEqual(['Finish the text, Fri 12 Mar'])
  })

  test('are only the next ones, and could be every week', () => {
    expect(read('gym mon wed fri 7am')).toEqual([
      'Gym, Fri 12 Mar 07:00, 60 min workout',
      'Gym, Mon 15 Mar 07:00, 60 min workout',
      'Gym, Wed 17 Mar 07:00, 60 min workout',
    ])
    expect(understood('gym mon wed fri 7am').couldRepeat).toBe(true)
    expect(read('gym mon wed fri 7am every week')).toHaveLength(1)
    for (const text of ['gym fri 7am', 'gym every mon wed fri', 'gym mon wed, read', 'gym', '']) {
      expect([text, understood(text).couldRepeat]).toEqual([text, false])
    }
  })
})

describe('words that only look like it stay in the title', () => {
  test.each([
    ['call every client', 'Call every client, today'],
    ['read every chapter', 'Read every chapter, today'],
    ['daily standup 9:00', 'Daily standup, today 09:00'],
    ['write the weekly report', 'Write the weekly report, today'],
    ['wait until the paint is dry', 'Wait until the paint is dry, today'],
  ])('%s', (text, line) => expect(read(text)).toEqual([line]))
})

describe('what can not repeat like that says so, and nothing is added', () => {
  const HABIT = 'I can only repeat on certain days, like "every mon and thu". For "3 times a week", make a habit.'
  const WHICH = 'I can\'t do "the first Monday of a month" yet. Try "every month on the 1st" or "every 4 weeks on mon".'
  const WITHOUT = 'I can\'t leave out days yet. Add it first, then remove the days you don\'t want.'
  const UNTIL = 'Until when? Try "until June", "until 5 June" or "for 3 weeks".'
  const NOT_THIS = 'Only something to do can repeat.'
  const OFTEN = 'How often? Try "every 2 weeks", "every mon and thu" or "every month on the 1st".'
  test.each([
    ['gym 3 times a week', HABIT],
    ['gym twice a week', HABIT],
    ['gym 3x per week', HABIT],
    ['drink every hour', 'Something can repeat on days, but not within a day.'],
    ['drink every 2 hours', 'Something can repeat on days, but not within a day.'],
    ['drink twice a day', 'Something can repeat on days, but not within a day.'],
    ['call every first monday', WHICH],
    ['call on the last friday of every month', WHICH],
    ['call every second tuesday of the month', WHICH],
    ['gym every day except sunday', WITHOUT],
    ['gym every day but not on friday', WITHOUT],
    ['gym every day until christmas', UNTIL],
    ['gym every day until next week', UNTIL],
    ['gym every day until 30.6.', UNTIL],
    ['gym every day until 2027-06-30', UNTIL],
    ['take pill twice daily', 'Something can repeat on days, but not within a day.'],
    ['gym every other weekday', OFTEN],
    ['gym every few days', OFTEN],
    ['gym every now and then', OFTEN],
    ['gym every 2-3 days', OFTEN],
    ['pay every 1st and 15th', 'Only one date in a month. Add it once for each date.'],
    ['pay every 32nd', 'No month has a day 32.'],
    ['pay every april', 'On which day? Try "every 1 April".'],
    ['gym every mon 7am and wed 6pm', 'I can only do one time for all days. Write two things, with a comma between them.'],
    ['gym until june', 'How often? Try "every day until June".'],
    ['gym every monday until friday', 'Gym would end before it begins.'],
    ['gym every 0 days', 'Something can repeat every 1 to 999 days, weeks, months or years.'],
    ['gym every 5000 days', 'Something can repeat every 1 to 999 days, weeks, months or years.'],
    ['every day', 'What do you want to do?'],
    ['every day 7am', 'What do you want to do at 07:00?'],
    ['2 glasses every day', NOT_THIS],
    ['slept 7h every day', NOT_THIS],
    ['gym done every day', NOT_THIS],
    ['move gym to every monday', 'Click on it to change how it repeats.'],
    ['gym every day mon wed', 'Every day, or only on Mon and Wed?'],
  ])('%s', (text, words) => {
    const start = startedWorld()
    const world = after(start, addItem(start, { title: 'Gym', day: TODAY }))
    expect(problem(text, world)).toBe(words)
    expect(understood(text, world).changes).toEqual([])
  })
})
