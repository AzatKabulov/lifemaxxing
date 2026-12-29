# Phase 2: Plan

**In simple words:** this phase builds everything for planning ahead: your week as a calendar, a page for all tasks, a focus timer and notes. At the end you can plan a full week in ten minutes.

**How to start:** say "start phase 2". Claude opens a session called **2. Plan** with the prompt below. You can also paste the prompt into a new session yourself.

**Ready?**
- [ ] Phase 1 is finished and on `main`
- [x] The website has its own address on Vercel
- [ ] You have signed in once, ticked a line, reloaded, and it was still ticked
- [ ] Sign-ups are closed

---

## The prompt

You are building phase 2 of Lifemaxxxing, a planner for one person. This session is called "2. Plan".

**Read first, in this order:** `docs/PLAN.md`, `docs/DESIGN.md`, `docs/LATER.md`, `docs/phases/1-start.md` (the part "Supabase" and the working rules are still true), then the newest file in `docs/handoffs`. Open `design/preview.html` in a browser: that is the approved look.

**Goal:** the owner can plan a full week in ten minutes.

**First of all:** check the four "Ready?" points above. If one is missing, stop and tell the owner in simple words what to click. Then look at `client_errors` in the real database: whatever went wrong in the first days of real use is fixed before anything new is built.

### The pieces, in order

**2.1 My week**
- The page "My week" with a week and a month. What is planned comes from the same `items` as Today, so a change on one page is there on the other at once.
- Blocks are dragged between days and times, stretched at the bottom edge, and share the column when they overlap. The original stays as a ghost, a message says "Pilates: Wed to Fri" with Undo, and Esc cancels. All of it also works with the keys.
- A line shows the current time. The areas can be filtered, each with icon and name, never by color alone.
- A tray on the side holds tasks without a time, ready to be dragged in.
- A click on a day of the month opens that day.
- *Done when* a week with 30 blocks can be dragged at 60 frames a second, and a block that was moved here stands in its new place on Today.

**2.2 Quick add**
- The text box understands more: "gym mon wed fri 7am", "every 2 weeks", "until June". It shows what it understood before it adds.
- Repeating things. The columns `items.repeat` and the table `item_days` are there since phase 1, but no page uses them yet. Moving, finishing or skipping one day never changes the others, and changing the rule never changes days that are over.
- Ctrl+K opens one box on every page: add, find, go to a page.
- *Done when* every example in the tests is understood or honestly refused, and a repeat works over the change between summer and winter time and over the end of a month.

**2.3 Tasks**
- The page "Tasks": Inbox, Today, Coming up, by project, Done. Small steps, due day, length, repeat.
- A task can be dragged onto a day.
- Projects are changed here too, with the same actions as the card "My projects".
- *Done when* 500 tasks open and scroll without a dropped frame, and a due task shows up among the ideas of the morning check-in.

**2.4 Focus timer**
- 25/5, 50/10, 90/20, 10/2 and own times. It can start from any task, and it gets a card on Today.
- The ring is drawn from the end time, so it never drifts. A reload, a closed laptop or a second tab doesn't stop it.
- A finished round logs `focus_min`, like a ticked line logs its minutes.
- New tables: `focus_presets` and `focus_sessions`.
- *Done when* a round that ends while the laptop is closed is counted once, with the right minutes.

**2.5 Notes**
- Write, find, pin, link a note to a day. Saved while typing, also without a connection.
- New table: `notes`, with plain text for the search.
- *Done when* nothing typed is ever lost, also when the tab is closed in the middle of a word, and 1,000 notes are searched while typing.

**2.6 Test and finish**
- Plan one full made-up week in a real browser, and stop the time: ten minutes at most. Then live two days of it, from 07:00 past 04:00 the next morning. Try all 7 colors. Fix what you find.
- Export the data once. The new tables have to be in it.
- Write `docs/phases/3-start.md` in the same form as this file.
- Send the owner a short message with pictures, what they can do now, and the prompt for phase 3. Then stop.

### New tables
- One migration for each piece that needs one, tested in PGlite first, with the same tests for the access rules as the first tables: as a stranger, as the owner and as a second account.
- By now there are real entries of the owner in the database. So a migration only adds. Before it runs, ask the owner to press "Download my data" on the page Me.
- Never read, print or copy the owner's entries. For checks, count rows.

### Working rules
The same as in `docs/phases/1-start.md`, and these on top:
- Everything that is changed goes through an action, with Undo.
- What repeats, overlaps or is due is worked out in `packages/core`, with the test first. The phone app will need the same rules.
- The most important browser tests also run in Safari's engine, which Playwright brings along as `webkit`. The first try with it, at the end of phase 1, found five mistakes that Chrome doesn't show. One of them is still open: text in a field is lost when Safari loads the page again. That one, and what the tests need, is in `docs/handoffs/1.6.md`.
- The first page stays below the limit of `pnpm size`. The new pages come as files of their own.

**Skills that help here:** gestures, animate, animation-performance, supabase, test-driven-development, webapp-testing.
