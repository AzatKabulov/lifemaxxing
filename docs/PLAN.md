# Lifemaxxing: the plan

Written on 25 December 2026. Status: approved. Phase 1 is built and waits for its first real use.

This is a planner for one person: you. You open it in the morning, close your day in it at night, and everything you plan lives in between. Laptop first. The phone app comes after, with the same account and the same data.

**The goal:** you never need a second app to plan your life.

- How it looks: open [the clickable preview](../design/preview.html)
- Ideas saved for later: [LATER.md](LATER.md)
- Technical details: [DESIGN.md](DESIGN.md)

---

## What's in it

**Today**
- Your day from morning to evening, with what's next at the top
- Morning check-in, about a minute: how you slept, how you feel, your 3 big things
- Evening check-in, about a minute: what got done, what moves to tomorrow, one good thing
- Food and water, sleep, movement, supplements, reading, habits, and things you're quitting
- Quick tasks you swipe away
- Day rings and a day score
- People I love, calm mind with a breathing circle, my projects, medals, a quote
- You choose which cards you see and where they sit

**Planning**
- My week: a calendar where you drag things around, plus a month view
- A box that understands "gym mon wed fri 7am"
- Tasks: lists, projects, due dates, small steps, repeating tasks
- Focus timer from any task: 25/5, 50/10, 90/20, 10/2, and your own
- Notes

**Your year**
- Top 10 goals for 2027
- Life wheel with 8 areas and a life score
- Habits to build and habits to quit
- Year view: 365 dots, brighter for better days
- "How was your week?" every week

**AI, on Gemini's free models**
- Tell me your day: type or say "move gym to 6 pm" and it happens
- Four coaches: sleep, food, movement, planning
- Patterns: what really affects your days
- My mind today: energy, focus and tiredness

**The look**
- Glass, in phthalo green, with 6 more colors you can switch to any time

I added two things that aren't in the video. A full **Tasks page**, because the video only has a small quick-tasks card and you want to plan everything here. And **one box for everything**: press Ctrl+K on any page to add, find or change something.

---

## How it all connects

You tap once, and everything that should know about it knows.

> You finish **Gym** on Today. The habit is ticked, 60 minutes go to your movement, your goal "Gym 3 times a week" moves, the Body part of your life wheel grows, your day score goes up, and today's dot in the year view gets brighter.

It works from the top down too:

> A goal for 2027 becomes small steps. The steps go into your week. Your week becomes your day.

---

## How it should feel

I went through your video a fifth of a second at a time. This is what it does, and ours will do it too.

| When you | It |
|---|---|
| click another page | slides and stretches the white pill over to it, fades the old page and builds the new one piece by piece |
| tap the glass | raises the water in a wave with bubbles, lights up the next bar and changes the number dot by dot |
| drag the sleep dial | lights the lines one by one, moves in 15-minute steps and changes the word from poor to fair to good |
| tick something | runs a light across the line and folds it away into Done, while the others slide up |
| take a supplement | pops a little sunburst, dims the pills and turns the time into "Done" |
| hold + on reading | rolls the number like a counter, faster and faster |
| drag a calendar block | follows your mouse, makes the other blocks share the space, and shows "Pilates: Wed to Fri" |
| scroll down | draws each chart as you reach it |
| open the life wheel | grows the slices out one by one |

My additions:

| When you | It |
|---|---|
| move the mouse over a card | tilts it slightly, with a soft light that follows you |
| close your day | sends today's dot flying into your year |
| open the year view | lights up the dots in a wave, starting in January |
| run the focus timer | empties the ring smoothly and ends with a small burst |
| talk to it | makes the glowing ball move with your voice |

**Rules that keep it smooth**
- It reacts the moment you click. Saving happens in the background.
- An animation never blocks a click. The preview had exactly that bug, so it's now a test.
- 60 frames a second on your laptop, measured and not guessed.
- Almost everything can be undone.
- Soft sounds and big animations each have an off switch.

---

## The AI

All of it runs on Gemini models that Google lists as free (checked on 25 December 2026):

| Job | Model |
|---|---|
| Understanding "move gym to 6 pm" | gemini-3.5-flash-lite, the fast one |
| Turning your voice into text | gemini-transcribe-1 |
| Coaches, patterns, weekly summary | gemini-helium, one of the smartest free ones |

If one is busy or gone, the app uses the next free one. If the free limit for the day runs out, the planner still works and only the AI waits.

**How it studies your patterns properly**

1. The app writes down the numbers of every day: sleep, water, movement, focus, tasks done, mood, energy.
2. After a month, it compares your days with maths, not guesses. For example: days after 7+ hours of sleep against the other days.
3. It throws out anything that looks like luck, that only happens because of weekends or because good days come in a row, or that rests on too few days.
4. Only then does Gemini explain what's left in simple words, and suggest one small thing to try for a week.
5. It checks every pattern again each week. If one stops being true, it goes away.
6. You always see how many days it's based on, and you can answer "true for me" or "not really".

**When to expect it:** strong patterns usually show up after 4 to 6 weeks of logging, medium ones after 2 to 3 months, and small ones after about half a year. Many real ones are small. I tried this on thousands of made-up diaries. Anything sooner would mostly be a guess, so until then you see how many days it has collected. Once in a while one will still be luck. That's why it keeps checking, and why you can say "not really".

Before you see it, I test it on made-up data with a pattern hidden inside, and on random data with nothing inside. It has to find the first and stay quiet on the second.

**The catch with free**

On the free plan, Google may use what the app sends to improve its products, and people at Google may read it. So the app only sends what a job needs:
- Commands: your sentence, plus the names and times of your plans that week
- Voice: your recording
- Coaches and patterns: numbers, and what you type to a coach
- Your notes and journal: never, unless you switch it on yourself

Google also asks that you are 18 or older. In the EU, the UK and Switzerland it only allows the paid version for apps like this. That doesn't apply to you, so the free one is fine.

---

## The 5 phases

Each phase ends with something you can really use.

### Phase 1. Today
You can log a whole real day, from waking up to going to bed.

| Piece | What you get |
|---|---|
| 1.1 Setup | The project on GitHub with automatic checks, the database, your private login and a web address |
| 1.2 Look and feel | Glass, 7 colors, dot numbers, the sliding menu, sounds and all the basic moves |
| 1.3 Your day | The day list, next up, adding and moving things, quick tasks, rings and score |
| 1.4 Daily cards | Food and water, sleep, movement, supplements, reading, habits, quitting, and the smaller cards |
| 1.5 Check-ins | Morning, evening, choosing your cards, basic settings |
| 1.6 Test and finish | I use it like you would for a full day and fix what I find |

**Done when** a full day works from the morning check-in to the evening one, and it's all still there after a reload.

### Phase 2. Plan
You can plan your whole week here.

| Piece | What you get |
|---|---|
| 2.1 My week | The calendar: drag, stretch, overlap, month view |
| 2.2 Quick add | "gym mon wed fri 7am", repeating things, Ctrl+K from any page |
| 2.3 Tasks | Lists, projects, due dates, small steps, drag a task onto a day |
| 2.4 Focus timer | The presets, your own, and start from any task |
| 2.5 Notes | Write, find, pin, link a note to a day |
| 2.6 Test and finish | The same full check as in phase 1 |

**Done when** you can plan a full week in ten minutes.

### Phase 3. Goals
Your year, and how every day adds to it.

| Piece | What you get |
|---|---|
| 3.1 Top 10 for 2027 | Goals with steps that go into your weeks and days |
| 3.2 Life wheel | 8 areas, the life score, and one small thing to focus on this week |
| 3.3 Habits | Build and quit lists, habit of the week, streaks |
| 3.4 Year view | 365 dots. Click one to open that day |
| 3.5 Reviews | Weekly check-in, medals, the full Me page |
| 3.6 Test and finish | The same full check |

**Done when** every goal has a next step, and finishing that step on Today moves the goal.

### Phase 4. AI
It understands you and learns from your days.

| Piece | What you get |
|---|---|
| 4.1 Connect Gemini | Safely, with limits, backups and privacy switches |
| 4.2 Tell me your day | By typing and by talking, always with Undo |
| 4.3 Patterns | The study described above |
| 4.4 Coaches | Four coaches and a weekly summary, using your real numbers |
| 4.5 My mind today | Energy, focus and tiredness |
| 4.6 Test and finish | Real sentences, hidden patterns, and what happens when the free limit runs out |

**Done when** the things you'd really say work, and the pattern test passes.

### Phase 5. Finish
From good to great.

| Piece | What you get |
|---|---|
| 5.1 Animations | Every card and every click, gone over once more |
| 5.2 Speed | Fast to open, smooth everywhere |
| 5.3 Easy to use | First start, empty pages, help, keyboard shortcuts |
| 5.4 Your data | Download everything, weekly backup, and a test that a backup really restores |
| 5.5 One real week | You use it for a week. I fix everything that annoys you |

**Done when** you've used it for a week and nothing annoys you. Then the website is finished, and the phone app gets its own plan.

---

## How we work

- You say "start phase 1". I open a session called **1. Today** and work through 1.1 to 1.6.
- When a session gets too full, I write a handoff note and open the next one myself.
- I work in small steps: a small change, a pull request, automatic checks. When all checks are green, I merge it.
- After each piece you get a short message in simple words, with a picture.
- At the end of a phase you get a ready prompt for the next one. The first is [here](phases/1-start.md).

## What I need from you

**Before phase 1**
1. GitHub's command-line tool, installed and signed in. Done on 25 December.
2. The Lifemaxxing repository stays public. It holds the code and these plans, never your data.
3. A separate Supabase account for this project. Done on 25 December.

**During phase 1**
4. A free Vercel account, so the website gets its own address.

**Before phase 4**
5. A free Gemini key. I'll give you the steps. You paste it in yourself, because I don't handle keys.

## How it's built, in short

- **The website:** React and TypeScript. It's one app that never reloads, which is what makes it feel smooth.
- **Your data:** a Supabase database that only your login can open.
- **The rules** (scores, streaks, repeats, patterns) sit in their own package, so the phone app can use exactly the same ones later.
- **The AI** goes through a small private server, so the Gemini key never reaches the browser.
- **Cost:** 0, as long as we stay on the free plans of Supabase, Vercel and Gemini.
