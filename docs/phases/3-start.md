# Phase 3: Goals

**In simple words:** this phase builds your year: ten goals for 2027 with their next steps, the life wheel, habits with their streaks, 365 dots, and a weekly look back. At the end every goal has a next step, and finishing that step on Today moves the goal.

**How to start:** say "start phase 3". Claude opens a session called **3. Goals** with the prompt below, and one for each piece beside it: 3.1, 3.2 and so on. You can also paste the prompt into a new session yourself.

**Ready?**
- [ ] Phase 2 is finished and on `main`
- [ ] You have planned at least one real week with it
- [ ] You pressed "Download my data" on the page Me after that week

---

## The prompt

You are building phase 3 of Lifemaxxing, a planner for one person. This session is called "3. Goals".

**Read first, in this order:** `docs/PLAN.md`, `docs/DESIGN.md` (above all sections 5, 6 and 7), `docs/LATER.md`, `docs/phases/1-start.md` (the part "Supabase" and the working rules are still true), then the newest file in `docs/handoffs`. Open `design/preview.html` in a browser: that is the approved look.

**Goal:** every goal has a next step, and finishing that step on Today moves the goal.

**First of all:** check the three "Ready?" points above. If one is missing, tell the owner in simple words what to click. Then look at `client_errors` in the real database: whatever went wrong in the first weeks of real use is fixed before anything new is built.

### The pieces, in order

**3.1 Top 10 for 2027**
- The page "Goals" with four tabs: Goals, Habits, Wheel, Year. This piece builds the frame and the first tab.
- A goal has a title, an area, a rank from 1 to 10 and one of four kinds: a number ("read 12 books"), a habit ("gym 3 times a week"), steps, or yes and no.
- Steps are `items` with a goal. So they can be dragged into the week and ticked on Today like everything else.
- Progress is worked out as in section 6 of the design, never typed in twice. "On track" is said in words, not only with a color.
- New table: `goals`. New columns: `items.goal_id` and `projects.goal_id`.
- *Done when* a goal without a next step says so, and a step that is ticked on Today moves its goal at once, also with Undo.

**3.2 Life wheel**
- 8 areas, an own rating for each month, the area score, the life score, and one small thing for the lowest area.
- The maths stands in section 6 of the design. An area without a rating, a habit and a goal is "not rated", never 0.
- New table: `area_ratings`.
- *Done when* the three cases of the area score (only the rating, only habits and goals, neither) are tested, and the wheel can be read without its colors.

**3.3 Habits**
- The tab "Habits" with two lists, build and quit. Habit of the week, the streak now and the best one.
- The habits are the ones from the cards on Today. Nothing exists twice.
- *Done when* a streak is right over a day that isn't due, over a change of the weekdays and over a habit that was stopped and started again.

**3.4 Year view**
- 365 dots with 5 steps of brightness. A day without a score is only an outline. Mouse and keys show the number, a click opens the day.
- A small one as a card on Today. When the day is closed, its dot flies into it: move 14 in the design.
- *Done when* a full year of sealed days opens without a dropped frame, and a day that is changed later changes its dot.

**3.5 Reviews**
- "How was your week?" once a week, about 12 medals, the full page Me and the weekly rhythm.
- New table: `weeks`.
- *Done when* the weekly check-in takes about two minutes, every step can be skipped, and a medal is never given for a day that nobody logged.

**3.6 Test and finish**
- Make ten goals in a real browser, then live a made-up month with them, faster than real time. The numbers at the end are written down by hand first. Try all 7 colors. Fix what you find.
- Export the data once. The new tables have to be in it.
- Write `docs/phases/4-start.md` in the same form as this file.
- Send the owner a short message with pictures, what they can do now, and the prompt for phase 4. Then stop.

### Several sessions side by side
- 3.1 comes first and alone, up to the table `goals` and the frame of the page. After that 3.2 to 3.5 can run beside each other.
- Each one has its own worktree, its own branch and its own port for the browser tests: `E2E_PORT`, set before the test copies are built. Two workers each.
- In files that all of them need, only add your own lines.
- Pull requests that wait for each other can stand on top of each other. Their checks run at the same time, and merging the top one brings all of them into `main`.
- One session leads. Only that one touches the real database, helps when two pull requests collide, and does 3.6.

### New tables
- One migration for each piece that needs one, tested in PGlite first, with the same tests for the access rules as the first tables: as a stranger, as the owner and as a second account.
- There are real entries of the owner in the database. So a migration only adds. Before it runs, ask the owner to press "Download my data" on the page Me.
- A pull request that needs a new table is merged after that table exists in the real database, because `main` goes live at once.
- Never read, print or copy the owner's entries. For checks, count rows.

### Working rules
The same as in `docs/phases/1-start.md`, and these on top:
- Everything that is changed goes through an action, with Undo.
- Progress, streaks and scores are worked out in `packages/core`, with the test first. The phone app will need the same rules.
- A number that isn't known is never shown as 0.
- The most important browser tests carry the tag `@safari`. They run in Chrome and once more in WebKit, the engine of Safari. Each new page gives it to one or two of its tests.
- Merge with `pnpm merge <number>`, never with GitHub's button.
- The first page stays below the limit of `pnpm size`. The new pages come as files of their own.

**Skills that help here:** dataviz, animate, animation-performance, supabase, test-driven-development, webapp-testing.
