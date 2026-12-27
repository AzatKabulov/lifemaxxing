import type { NoteBody } from '@lifemaxxing/core'

// The made-up notes of the demo copy.

type Node = Record<string, unknown>

const line = (text: string): Node => ({ type: 'paragraph', content: [{ type: 'text', text }] })
const head = (text: string): Node => ({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text }] })
const list = (...texts: string[]): Node => ({ type: 'bulletList', content: texts.map((text) => ({ type: 'listItem', content: [line(text)] })) })
/** A star is a tick. */
const checks = (...texts: string[]): Node => ({
  type: 'taskList',
  content: texts.map((text) => ({ type: 'taskItem', attrs: { checked: text.endsWith('*') }, content: [line(text.replace('*', ''))] })),
})
const body = (...content: Node[]) => ({ type: 'doc', content }) as unknown as NoteBody

interface MadeUp {
  title: string
  body: NoteBody
  hoursAgo: number
  pinned?: boolean
  /** The day it is linked to, counted from today. */
  inDays?: number
}

export const NOTES: MadeUp[] = [
  {
    title: 'Weekend at the lake',
    hoursAgo: 1,
    inDays: 1,
    body: body(
      line('The hut is ours from Saturday morning. The key hangs behind the blue door.'),
      head('To pack'),
      checks('Tent and sleeping bags*', 'Rain jacket*', 'Cards and a good book', 'Coffee for two mornings', 'Swimming things'),
      head('Ideas'),
      list('Walk around the lake before breakfast', 'Rent a small boat', 'Soup over the fire'),
    ),
  },
  {
    title: 'Books to read',
    hoursAgo: 30,
    pinned: true,
    body: body(checks('The one about whales*', 'A short history of tea', 'Something funny for the train', 'Poems, one in the evening')),
  },
  {
    title: 'Tomato soup that worked',
    hoursAgo: 52,
    body: body(
      line('Roast the tomatoes for 40 minutes, with garlic and a little honey. That makes all the difference.'),
      line('Next time with more basil, and bread from the day before.'),
    ),
  },
  { title: 'Songs to learn', hoursAgo: 76, body: body(list('The slow one with four chords', 'Something with a capo', 'A birthday song')) },
  {
    title: 'Questions for the dentist',
    hoursAgo: 100,
    body: body(list('Is a softer brush better?', 'How often should I come?')),
  },
  { title: '', hoursAgo: 150, body: body(line('Gift idea: a plant that is hard to kill.'), line('Or a really good lamp for the desk.')) },
  { title: 'What went well in August', hoursAgo: 260, body: body(line('Slept before midnight almost every day. The walks at noon help more than I thought.')) },
]
