# Lifemaxxing: technical design

For the sessions that build it. The simple version is [PLAN.md](PLAN.md). Written on 25 December 2026, approved the same day.

Words in this file: **owner** is the person this is for. **Life day** is a day that starts at 04:00, so 01:30 at night still counts as yesterday.

## 1. Intent

**Why:** the owner saw a glass-style planner in a reel and wants their own, better: "everything I need over here", very interactive, very smooth, easy to use. It has to be nice enough to open every day for a year.

**Goals**
1. One place for the day, week, tasks, habits, notes and goals of one person.
2. Log once, and every screen that depends on it changes at once.
3. Movement and touch at least as good as the reel.
4. Free to run.
5. A phone app can use the same data and the same rules later, without a rewrite.

**Not now:** everything in [LATER.md](LATER.md), sharing, more than one user, a phone layout, other languages.

**What would make it a failure even if it works:** logging feels like a chore, a click gets lost, numbers on two cards disagree, the AI states things that aren't true, or a day of data disappears.

## 2. Approaches considered

| | A. React app + Supabase | B. Next.js on Vercel + Supabase | C. One Expo app for web and phone |
|---|---|---|---|
| Feel on the laptop | Best. One page that never reloads | Good. Page changes can wait for the server | Weakest. Glass and rich pointer work are harder |
| Work now | Least | More moving parts that a private app doesn't use | Most |
| Phone later | New screens, shared rules and data | Same as A | Screens partly shared |
| Risk | Low | Low | High for the look the owner wants |

**Picked: A.** Everything sits behind a login, so there is nothing for search engines and no reason to render on a server. The owner left this choice to us.

## 3. Shape

```
apps/web          React + Vite. Screens, animation, pointer work
packages/core     Pure TypeScript. Rules, maths, parser, pattern engine. No React, no network
packages/data     Supabase client, queries, write queue. An in-memory twin for tests and demo data
supabase/         Database migrations, access rules, the "ai" edge function
docs/             Plan, design, handoffs, phase prompts
design/           The approved look (preview.html holds the exact colors)
apps/mobile       Later. Uses core and data as they are
```

pnpm workspaces. No extra build orchestrator until there is a need.

**Main libraries**, latest versions on 25 December 2026. Piece 1.1 checks that they work together and pins them.

| Job | Library |
|---|---|
| UI | react 19.3, vite 8.4, typescript 7.1 (strict) |
| Style | tailwindcss 4.3 with CSS variables for the 7 colors |
| Movement | motion 15, canvas for water and sparkles |
| Pages | @tanstack/react-router 1.172 |
| Rows and saving | our own small store in `packages/data`, with idb 8 for the copy in the browser. No React Query: the rows have to be there without a connection and after a reload, and two systems for the same rows would sooner or later disagree |
| Backend | @supabase/auth-js and postgrest-js 2.121: only the login and the tables, because all of supabase-js makes the first page 25 kB bigger |
| Shapes of data | zod 4.6 |
| Notes editor | @tiptap/react 3.35 |
| Dates in text | chrono-node 2.10 plus our own rules |
| Tests | vitest 5.1, @playwright/test 1.66 |
| AI (server side only) | @google/genai 3.12 |

## 4. The one rule: log once, work out the rest

```
click / drag / check-in / timer / AI
        |
        v
   an action (packages/core/actions)     one list of things that can happen
        |
        +--> screen updates now (same frame)
        +--> write queue --> Supabase    retried until it is saved
        |
        v
   rings, score, habits, goals, wheel, year   always worked out, never typed in twice
```

- **Actions** are the only way to change anything: `addItem`, `moveItem`, `finishItem`, `dropItem`, `logMetric`, `removeLog`, `saveNote`, `startFocus` and so on. A click, the text box, the check-ins and the AI all use the same ones. That gives one Undo, one place to test, and an AI that can't do anything a click can't.
- Ids are made on the laptop, so a new thing can be used before the server answers.
- Undo hides a row (`deleted_at`). Nothing is really deleted by a click.
- If saving fails it retries quietly. After 3 tries a small "not saved yet" dot shows near the day score. The queue survives a reload.
- Two tabs, or later the laptop and the phone: the last change to a field wins, and the app reads the newest data again when the owner comes back to it.

## 5. Data

Every table has `user_id`, `created_at` and `updated_at`, and row level security with `user_id = auth.uid()`. Sign-ups are closed after the owner's account exists.

| Table | What it holds |
|---|---|
| `profiles` | name, timezone, day start (04:00), evening time (21:00), week start (Monday), color, sound, less motion, 24-hour clock, `ai_on`, `ai_may_read_notes` (off) |
| `areas` | the 8 life areas: Body, Mind, Money, Love, Family & home, Work, Growth, Joy. Name and icon can change |
| `metrics` | things that can be counted: water_ml, sleep_min, steps, workout_min, pages, focus_min, calm_min, mood, energy, and one yes/no metric per simple habit. `adds` is `sum`, `last` or `check` |
| `metric_targets` | metric, from_day, value. Targets keep their history, so changing today's goal never rewrites the past |
| `logs` | **the source of truth.** metric, life day, time, value, `meta` (bed and wake time for sleep), `source` (tap, check-in, timer, item, ai), `source_id`, `deleted_at` |
| `habits` | name, icon, area, metric, kind (`build` or `quit`), card (sleep, food, move, supplements, people, calm), weekdays or times per week, time of day, dose, look (pill shape and color), start day |
| `items` | tasks, appointments and routines in one table: title, note, area, project, goal, habit, parent, day, start, length, timing (`fixed`, `flexible` with a window, `anytime`), due day, snoozed until, repeat rule, order, status, done at |
| `item_days` | notes about one day of an item: moved on from there by a check-in, or `skipped`, which takes one day out of a rule |
| `projects` | name, icon, area, goal |
| `days` | one row per life day: top 3, one good thing, journal, check-in times, final score, `facts` (the day's numbers, frozen). Mood and energy are logs like everything else |
| `focus_presets`, `focus_sessions` | the timer. A running session stores when it ends, so a reload doesn't stop it |
| `goals` | year, title, area, kind (`number`, `habit`, `steps`, `yes_no`), metric, target, dates, rank 1 to 10 |
| `area_ratings` | month, area, own rating 1 to 10 |
| `weeks` | weekly check-in answers, medals, summary |
| `notes` | title, body, plain text for search, pinned, linked day, when it was last written in |
| `cards` | Today layout: visible, order, size, settings |
| `patterns` | see section 9 |
| `coach_messages`, `ai_runs` | chat history, and one line per AI call for limits and debugging |
| `client_errors` | errors on the laptop, so a later session can see what went wrong |

An item with a habit or metric writes a log when it is ticked (Gym, 60 min, becomes `workout_min` 60) and hides that log when it is unticked. A finished focus round writes `focus_min` the same way. That is all "tap once" needs.

A repeat rule is small JSON: `{every: "week", step: 1, weekdays: [1,3,5], until: null}`. It can be turned into a calendar rule if Google Calendar is added. The row with the rule is never a line itself. Its days are worked out, each with an id that follows from that row and the day. When something happens to one day, that day becomes a row of its own with this id. When the rule changes, the old one is kept under `past` for the days before.

## 6. Rules and maths

All in `packages/core`, all with tests written first.

| Thing | Rule |
|---|---|
| Life day | 04:00 to 04:00 in the profile's timezone. Saved with each log |
| Plan ring | lines of today's list that are done / all lines. A habit with a time is a line too, so it counts in both rings. Small steps don't count. Empty list: ring is hidden |
| Water ring | water / target, at most 100% |
| Habits ring | build habits due today that are done / due today. Quit habits don't count here, or the ring would be part full before you did anything |
| Day score | plain average of the rings that show, 0 to 100. Sealed at the evening check-in or the next morning. A later change to that day seals it again |
| Nothing logged | unknown is not zero. A day without any log has no score and is left out of averages and patterns |
| Year dot | 5 steps of brightness from the day score. No score: only an outline. Hover and focus show the number, so it never depends on brightness alone |
| Build streak | due days in a row that were done. Today doesn't break it until it's over |
| Quit streak | days since the last slip. A slip restarts it. The best run is always kept |
| Sleep words | goal is a range, 7 to 9 h by default. Poor: more than 1.5 h under it. Fair: under it. Good: the first hour in it. Great: the rest of it. Above it: Good, marked "long night" |
| Quick tasks | open items with no day and no project. Right is done, left hides it until tomorrow |
| Leftovers | unfinished items of yesterday are offered in the evening and morning check-ins: tomorrow, later or drop. Nothing moves by itself |
| Goal progress | number: total / target. habit: days or weeks met / passed. steps: done / all. On track: progress is at most 10 points behind the time that has passed |
| Area score | 0 to 10. 60% own rating this month, 40% habits and goals of that area in the last 28 days. Only one of the two: use that one. Neither: "not rated" |
| Life score | average of the rated areas x 10, out of 100 |
| Area status | under 4 "Needs you", 4 to under 7 "Watch", 7 and up "On track" |
| Focus this week | the lowest area, with one step of about 5 minutes |
| Medals | about 12 simple weekly rules. "Next up" shows the closest one |

## 7. Screens

Left menu, as high as the window: Today, My week, Tasks, Goals, Notes, Coaches, Edit, Me.

**Today.** Top: the date and the day score. The color circles are on the page Me, and the greeting is in the morning check-in. Then the day list with "next up", the "Tell me your day" box, and the rings. Then cards: my mind today, food and water, sleep, move my body, supplements, habits and habit of the week, quitting, quick tasks, reading, focus timer, people I love, calm mind with breathing, my projects (each active project with its next steps), medals, how was your week, quote (a list the owner can edit), small year view. Past days open from the week strip and can still be changed.

**Ctrl+K, on every page.** One box to add, find, or go to a page or a day. On My week and Tasks, what has no day stays without one. A click on an empty hour of the week opens the same box for that day and time. The round button at the top of each page opens it too. What is there already comes first, then "Add" with what it understood. It finds lines, quick tasks, steps, projects, habits and notes, and begins a new note.

**Morning check-in.** Opens on the first visit of a life day. Sleep dial, energy and mood, leftovers, 3 big things (suggested from due tasks, goals and leftovers), start. Can be skipped at every step.

**Evening check-in.** From the evening time on, a card at the top invites you. Tick what got done, place the leftovers, mood, one good thing, then the score is revealed and the dot flies to the year.

**My week.** Week and month. Blocks drag between days, stretch at the bottom edge and share the column when they overlap. A line shows the current time. Area filters. A tray on the side holds tasks without a time, ready to be dragged in.

**Tasks.** Inbox, Today, Coming up, by project, Done. Small steps, due day, length, repeat.

**Goals.** Tabs: Goals, Habits, Wheel, Year.

**Notes, Coaches, Edit, Me.** Edit shows, hides, orders and sizes the Today cards. Me holds name, times, color, sound, motion, AI switches and data download.

**Every screen needs** an empty state that says what to do, a loading state that never flashes blank, and an error state with a way forward.

**Sizes:** made for 1280 to 1920 wide. Below 1100, two columns. Phone width shows a plain readable page until the phone app.

## 8. Look and movement

### Look
- The 7 color sets are the CSS variables in `design/preview.html`: phthalo green (main, `#123524`), midnight blue, violet, dark red, burnt orange, gold, graphite. Move them into the design tokens unchanged. In warm colors the water stays cool, so it never looks like juice or beer.
- Glass is a see-through gradient over one still, pre-blurred background. No live blur behind cards, because it is slow.
- Font Outfit, shipped with the app. Big numbers use 5x7 dot digits.
- Text contrast is at least 4.5 to 1 in all 7 colors, checked by a script on the rendered page.
- Sounds are short, soft and quiet: tick, pour, dial click, done. One switch turns them all off.
- Ring colors must differ for colorblind eyes too. Life areas always show icon and name, never color alone.

### Timing

| Token | Value | For |
|---|---|---|
| tap | 90 ms, scale 0.97 | every press |
| quick | 180 ms, `cubic-bezier(.2,0,0,1)` | ticks, chips, hover |
| card | 320 ms, 45 ms apart, 500 ms in total at most | cards building up |
| page | old one fades in 120 ms, new one uses `card` | page change. Clicks work from the first frame |
| springs | snap 520/38, soft 260/28, bounce 420/20 (stiffness/damping) | anything dragged or released |
| celebrate | 900 ms at most, on its own layer that ignores the mouse | medals, day closed, goal reached |

### Signature moves
Numbers 1 to 11 are in the reel (time in brackets). The rest are ours.

1. **Menu pill** (11.0 s): one shared shape slides to the new item, stretches on the way, and the words under it dim.
2. **Page build** (11.0 to 11.6 s): old content fades to the bare background, header comes first, then cards, then numbers.
3. **Water** (5.2 to 6.8 s): click the glass or "+ glass". Surface is a row of springs on canvas, with bubbles. The next bar segment flashes. The mouse makes small waves.
4. **Dot digits** (6.2 s): only the dots that differ change, a few ms apart.
5. **Sleep dial** (4.0 to 5.0 s): drag the handle in 15-minute steps, lines light one by one, the word and times change live. Arrow keys work too.
6. **Tick a line** (2.0 to 3.4 s): light runs across with a small star, the line folds into Done, the others slide up, "+1" pops. A second click within 350 ms cancels it.
7. **Supplement** (1.6 s): sunburst with a check, pills dim, the time chip turns into Done.
8. **Hold to count** (9.4 to 10.8 s): digits roll upwards like a counter. After 350 ms it repeats, from every 180 ms down to every 40 ms.
9. **Calendar drag** (8.4 to 9.2 s): the block follows the mouse, the original stays as a ghost, blocks share the column, a message says "Pilates: Wed to Fri" with Undo. Esc cancels.
10. **Charts** (7.4 s): draw themselves the first time they are seen.
11. **Life wheel** (11.2 to 11.6 s): slices grow out 40 ms apart, the score counts up.
12. **Quick task swipe:** the card tilts as you pull and flies off with your speed. Arrow keys work too.
13. **Year:** dots light up column by column. Hover shows that day, click opens it.
14. **Day closed:** today's dot flies from the score ring into the year. It comes with the year view in 3.4. Until then the day ends with the score reveal.
15. **Focus ring:** drawn from the end time, so it never drifts. Slow glow, small burst at the end.
16. **Voice ball:** moves with the loudness of the microphone.
17. **Card tilt:** 2.5 degrees at most, with a light spot. Only with a real mouse, one card at a time.
18. **Color change:** the new color applies at once. A soft ring spreads from the circle as decoration.
19. **Medals:** a shine passes over them. A new one turns over in 3D.

### Rules
- Move and fade only (`transform`, `opacity`). Never animate blur, shadow or size of big things.
- Everything can be interrupted. No animation may swallow a click.
- Loops stop when they are off screen or the tab is hidden.
- "Less motion" (system setting or the switch in Me) turns moves into 120 ms fades and stops the tilt, sparkles and waves.

### Learned from the preview
Fading 20 color variables got stuck halfway, and a browser page transition swallowed the next click. So: change colors at once, and test every clickable row with fast real clicks.

## 9. AI

### How a call works
Browser → edge function `ai` (checks login, daily limit, job name) → Gemini → answer checked against a zod shape → browser. One retry, then the next model, then a friendly "AI is resting". The key lives only in Supabase secrets, and the owner pastes it in themselves.

| Job | Model, then fallback | What is sent | Own daily limit |
|---|---|---|---|
| `command` | gemini-3.5-flash-lite, gemini-3.8-flash | the sentence, titles and times of this week's items, habit names | 100 |
| `voice` | gemini-transcribe-1, then audio to gemini-3.5-flash-lite | the recording, not stored | 60 |
| `coach` | gemini-helium, gemini-3.8-flash | numbers of the last 28 days, the chat | 30 |
| `explain_patterns` | gemini-helium, gemini-3.8-flash | the tested results, no raw days | 3 |
| `week_summary` | gemini-helium, gemini-3.8-flash | numbers of the week | 2 |

Facts from Google's own pages on 25 December 2026: these models are free of charge on the free tier and support structured output (the transcriber is speech only). Free limits for the text models are only shown inside AI Studio. For the transcriber they are 30 a minute and 300 a day. Batch is not on the free tier. Free content may be used to improve Google's products and may be read by human reviewers. Users must be 18 or older. In the EEA, Switzerland and the UK only the paid tier may be offered to users.
Model names live in one config file, because they change often. Check them again in 4.1.

**Personal data:** notes, journal and "one good thing" are never sent unless `ai_may_read_notes` is on.

### Commands
1. Our own parser in `packages/core` tries first. "gym mon wed fri 7am", "2 glasses", "slept 7h30" and "move gym to 6 pm" need no AI, so they are instant and free.
2. If it isn't sure, Gemini gets the list of actions as tools and returns the ones to do.
3. The app checks them against the same rules as a click. One small change is done at once with Undo. More than one, or anything that removes something, is shown first.

### Patterns
Runs when the app is first opened in a new week. No scheduler needed.

1. **Data:** `days.facts`. Starts at 30 logged days. Before that the card shows how many days it has, and plain counts without any claim. A day counts for a pair only when both sides were really logged. No water logged means unknown, not zero.
2. **Pairs:** a fixed list of sensible causes and effects, and the cause always comes first in time: last night's sleep → today, today's workout → tonight's sleep. Causes: bedtime, sleep, distance from the sleep goal, water, workout, focus, first task time. Effects: tasks done, mood, energy, focus, sleep. Only the 12 most sensible pairs until day 90, then the full list of about 40. Fewer pairs means real ones are found sooner.
   **Never pair a thing with a number it is part of.** The day score is made of water, tasks and habits, so it isn't used here. "You score higher when you drink more" would always be true and mean nothing.
3. **Prepare:** take away the normal difference between weekdays and weekends, from the cause and from the effect.
4. **Test for luck:** a rank correlation (Spearman, average ranks for ties) over every day's real value. Good days often come in a row, which makes a plain test too sure of itself. So the result is made weaker by how much days resemble the day before: `z / sqrt((1+r)/(1-r))`, where `r` is the day-to-day similarity (lag-1 autocorrelation) of the cause times that of the effect, never below 0. Then a Benjamini-Hochberg correction for the number of pairs tried (false discovery rate 10%).
5. **Useful size:** split the days at the goal or the middle value, with at least 10 days on each side. The difference must be at least 10% and point the same way in the first and the second half of the days. This split is also what the owner reads: "after 7+ hours you finish 5 tasks instead of 4".
6. **Label:** "early sign" (30 days or more), "likely" (60 or more), "strong" (90 or more and still true after 4 weekly checks).
7. **Explain:** Gemini gets only the results that passed. It picks up to 3, writes one simple sentence each and one small thing to try. Numbers are filled in by the app. A sentence without a matching result is dropped.
8. **Words:** "goes together with", never "causes".
9. **Keep checking:** each week. Every check gives luck another chance, so a new pattern is shown only after it passed two weeks in a row, and one that fails twice in a row is retired. "Not really" from the owner hides it.

**What to expect.** One check, on made-up diaries where days resemble each other a little (0.3). Simulated on 25 December 2026, 700 diaries per number and 2,500 for the last two rows:

| 12 pairs, every value | 30 days | 45 | 60 | 90 | 120 | 180 |
|---|---|---|---|---|---|---|
| Strong link (0.6) found | 71% | 89% | 98% | 100% | 100% | 100% |
| Medium link (0.45) found | 36% | 54% | 70% | 92% | 97% | 100% |
| Small link (0.3) found | 12% | 18% | 28% | 46% | 66% | 83% |
| Small link found, but with 40 pairs | 7% | 10% | 15% | 32% | 42% | 73% |
| Nothing hidden, something shown | 10% | 10% | 8% | 9% | 8% | 10% |
| The same, when days are very alike (0.5) | 12% | 10% | 11% | 9% | 10% | 9% |

Two earlier versions were worse. Without the correction for similar days, 21 to 35% of diaries with nothing hidden still showed something. Splitting days in two for the test found a medium link at 60 days in 44% of diaries instead of 70%.
Real life is messier than this, so 4.3 repeats the test with the real code.

**Test before shipping** (12 pairs): a strong link is found at 45 days in at least 80% of diaries, a medium one at 90 days in at least 80%. With nothing hidden, at most 15% show something, also when days are very alike.

### Coaches
Sleep, food, movement, planning. Each gets its own numbers and the current patterns, answers in a few sentences, must point to a real number, and can suggest one change that the owner can accept with a click. Health advice stays general and says when to see a doctor.

### My mind today
Energy, focus and tiredness from 0 to 100. The first version is a simple formula: last night's sleep against the goal, the last 3 nights, the morning energy answer, time of day and how full the day is. With 45 days or more, the weights are fitted to the owner's own answers. The card says "a guess from your sleep, check-in and plan, not medical advice".

## 10. Quality

**Tests**
- Rules, parser and patterns: unit tests first, then code.
- Access rules: every table is tested as the owner, as a stranger and logged out. This laptop has no Docker, so try PGlite first. The fallback is the Supabase stack on GitHub's machines.
- Main flows: Playwright with real clicks and drags, on the in-memory data, so tests never touch real days.
- Fast clicks: 7 different controls within a second, and all 7 count.
- Looks: screenshots and the contrast script in all 7 colors.
- Speed: a recorded trace of water, dial, tick, calendar drag and page change.

**Limits to stay within:** first open under 2 s on the owner's laptop, a visible reaction within 100 ms, 95% of frames under 16.7 ms, first page under 350 kB zipped.

**Every pull request** runs types, lint, unit tests, build, main flows and a scan for leaked keys. A piece is finished only after it was also used in a real browser.

**Keyboard and screen readers:** everything that can be dragged also works with keys. Focus is always visible.

**Safety:** the repository is public, so it holds code and plans only. No keys, no personal details and no real entries in files, tests or pictures. GitHub blocks keys at upload, and `main` only takes pull requests with green checks. `.env.local` is ignored by git, only the public Supabase key is in the browser, and row level security is on every table. The database sits in its own Supabase account.

**Backups:** the free database has none. So: "Download my data" in Me, a weekly copy in Supabase Storage made on first open, and a restore test in 5.4. Before that, each phase ends with a manual export.

**Free plan limits:** 500 MB database, 1 GB files, 2 active projects, and a pause after a week without use. Daily use keeps it awake. After a holiday the app shows "waking up" with what to do.

## 11. Where everything lands

| From the brief or the reel | Piece |
|---|---|
| Glass look, menu, 7 colors, dot numbers, sounds | 1.2 |
| Day list, next up, fixed and flexible times, week strip, Done list | 1.3 |
| Rings, day score, quick tasks, points popups | 1.3 |
| "Tell me your day" with simple typing | 1.3, better in 2.2, with AI and voice in 4.2 |
| Water, food checks, sleep dial and checks, supplements, reading | 1.4 |
| Steps, quick workout, quitting streaks with milestones | 1.4 |
| People I love, calm mind, breathing, my projects, quote | 1.4 |
| Morning and evening check-in, Edit page, basic Me page | 1.5 |
| Week and month calendar, drag, filters, time line | 2.1 |
| Quick-add with examples, repeats, Ctrl+K | 2.2 |
| Tasks page, projects, small steps | 2.3 |
| Focus timer with presets and own times | 2.4 |
| Notes | 2.5 |
| Top 10 for the year, steps, goal progress | 3.1 |
| Life wheel, life score, focus this week, tiny step | 3.2 |
| Habits, habit of the week, quit list | 3.3 |
| Year view | 3.4 |
| How was your week, medals, full Me page, weekly rhythm chart | 3.5 |
| AI connection, limits, privacy switches | 4.1 |
| Patterns | 4.3 |
| Coaches page, coach buttons on the cards, weekly summary | 4.4 |
| My mind today | 4.5 |
| Horoscope, period tracking, doctor's note, my route, modes | [LATER.md](LATER.md) |

## 12. Calls made for the owner

The owner can change any of these: Tasks is its own page. Modes waits, because its idea was saved for later. A slip restarts a streak, because fair streaks were saved for later. "People I love" is a checklist without reminders. 24-hour clock, timezone taken from the laptop, weeks start on Monday, the day starts at 04:00, the evening check-in at 21:00. English only. Login is by email link and stays signed in.

**Start values:** water 1.5 L (glass 250 ml, bottle 500 ml), sleep 7 to 9 hours, 8,000 steps typed in by hand, 20 pages. Supplements, habits and things to quit start empty and are picked at the first start.

## 13. Still to confirm while building

| Question | When | Answer |
|---|---|---|
| Do pull requests get their own Vercel preview on the free plan? If not, checks run on GitHub and locally | 1.1 | Yes, each one gets its own. Only the owner can open it, because it asks for the login at Vercel |
| Does everything work with TypeScript 7? If not, use the newest version that does | 1.1 | Yes, with oxlint as the linter |
| Can PGlite run our access rules? | 1.1 | Yes. The tests run the real migration as a stranger, as the owner and as a second account |
| Does the login email arrive with Supabase's own sender? It is limited, so the owner tests it. If not, use a password that the owner sets | 1.1 | Yes, it arrives and the first login worked. The sender only writes to members of the project's team, twice an hour. The web address has to be set in Supabase first, or the link leads to `localhost` |
| The real free Gemini limits, shown in the owner's AI Studio | 4.1 | |
