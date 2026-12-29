# Phase 1: Today

**In simple words:** this phase builds the base and the Today page. At the end you can log a whole real day, from waking up to going to bed.

**How to start:** say "start phase 1". Claude opens a session called **1. Today** with the prompt below. You can also paste the prompt into a new session yourself.

**Ready?**
- [x] GitHub's command-line tool is installed and signed in
- [x] The Lifemaxxxing repository stays public
- [x] A separate Supabase account with an empty project called Lifemaxxxing, connected to this folder

You'll also make a free Vercel account during 1.1. You'll be told when.

---

## The prompt

You are building phase 1 of Lifemaxxxing, a planner for one person. This session is called "1. Today".

**Read first, in this order:** `docs/PLAN.md`, `docs/DESIGN.md`, `docs/LATER.md`, then the newest file in `docs/handoffs` if there is one. Open `design/preview.html` in a browser: that is the approved look.

**Goal:** the owner can log a whole real day, from waking up to going to bed.

### The pieces, in order

**1.1 Setup**
- Check the three "Ready?" points above. If one is missing, stop and tell the owner in simple words what to click. If `gh` is not found, it is probably still there: use its full path, `C:\Program Files\GitHub CLI\gh.exe`. A new terminal tab finds it by name. Claude's own commands may need the full path until the app was restarted.
- Start git on `main`. First commit: README, .gitignore, `docs` and `design`. Push. From then on every change is a branch and a pull request. Commit with GitHub's hidden email address, `<id>+<login>@users.noreply.github.com` with both values from `gh api user`, set for this repository only. Protect `main`: only pull requests with green checks, and no approval needed, because the owner works alone.
- Make the workspace from section 3 of the design. Check that the library versions work together, then pin them.
- Write a short `CLAUDE.md` with the working rules below, so every session follows them.
- Checks on every pull request: types, lint, unit tests, build, main flows, leaked keys.
- Use the connected Supabase project, see "Supabase" below. First tables: `profiles`, `areas`, `metrics`, `metric_targets`, `logs`, `habits`, `items`, `item_days`, `projects`, `days`, `cards`, `client_errors`, each with tested access rules.
- Login by email link, one account, stays signed in. Close sign-ups after the owner's account exists.
- The owner connects Vercel. Then answer the open questions in section 13 of the design.
- *Done when* the owner opens the web address, signs in and sees an empty glass page, and a stranger can't get in or read anything.

**1.2 Look and feel**
- Move the 7 colors from the preview into the design tokens unchanged. Ship the font with the app.
- Build the basic parts: glass card, button, pill, chip, check line, dot digits, ring, bar, dial, counter, message with Undo, side sheet, dialog.
- Build the menu with the sliding pill, the page build-up, sounds and "less motion".
- A page only for us that shows every part in every color and state.
- *Done when* text contrast passes in all 7 colors, the fast-click test passes, and the moves stay within the frame limit.

**1.3 Your day**
- Actions, Undo, the write queue and the in-memory twin (section 4 of the design).
- The day list with "next up", adding by simple typing ("gym 6pm 60 min"), editing, dragging, the Done list, quick tasks with swipe, the rings and the day score.
- *Done when* you can plan and finish a day with the mouse only and with the keyboard only, and nothing is lost when the connection drops for a minute.

**1.4 Daily cards**
- Food and water, sleep dial, move my body, supplements, reading, habits, quitting with milestones, people I love, calm mind with breathing, my projects, quote.
- Supplements, habits and things to quit start empty, so each of those cards gets a simple way to add, change and remove them.
- *Done when* one tap on any card also updates its habit, ring and score, Undo works, and it's still there after a reload.

**1.5 Check-ins and Edit**
- Morning check-in, evening check-in, the Edit page, and a basic Me page (name, times, color, sound, motion).
- Seal every day (score and facts) from the first day on, so the year view and the patterns have real data later.
- *Done when* each check-in takes about a minute and every step can be skipped.

**1.6 Test and finish**
- Use it for one full made-up day in a real browser, from 07:00 past 04:00 the next morning. Try all 7 colors. Fix what you find.
- Export the data once.
- Write `docs/phases/2-start.md` in the same form as this file.
- Send the owner a short message with pictures, what they can do now, and the prompt for phase 2. Then stop.

### Supabase: two accounts, never mix them up
- The project for this app exists, is empty and is on the free plan. This folder reaches it through the connection `supabase-lifemaxxxing`, so its tools start with `mcp__supabase-lifemaxxxing__`.
- Another Supabase connector may be signed in to a different account with live apps. Never create, change, pause or delete anything through it.
- The project id, and which tools belong to which account, are in Claude's memory note `supabase-accounts` on this laptop. They stay out of this repository.
- If a session in another folder, such as a git worktree, doesn't have the connection: `claude mcp add --scope local --transport http supabase-lifemaxxxing "https://mcp.supabase.com/mcp?project_ref=<project id>"`.
- If it asks to sign in again: run `claude mcp login supabase-lifemaxxxing --no-browser` in a terminal tab, open the address it prints in the app's own browser, and let the owner press Authorize there. Another browser may be signed in to the other account.
- Before the first change, check with `get_project_url` that the address starts with the project id, and with `list_tables` that it is empty.
- Settings on the form when it was created: the data API is on, row level security turns on by itself for new tables, and new tables are **not** reachable from the app by themselves. So every migration must also grant access, for example `grant select, insert, update, delete on table ... to authenticated`.
- The database password is with the owner. Never ask for, accept or type a password. If a step needs Supabase's website, the owner signs in there themselves.

### Working rules
- The repository is public. Nothing personal goes into files, commits, pull requests, test data or pictures: no names, places, emails, account details or real entries. Notes like that belong in Claude's memory on this laptop.
- Before each piece, write a short build plan in `docs/plans`, for example `1.2-look-and-feel.md`.
- In `packages/core`, write the test first.
- Small commits, push often, small pull requests. Merge only when every check is green.
- Nothing is done until it was used in a real browser with real clicks, fast ones too.
- When the session gets too full, write `docs/handoffs/1.x.md` (done, next, decided, traps) and open the next session yourself, named like "1.3 Your day".
- Don't stop between pieces to ask. Stop only for what only the owner can do: sign-ins, keys, money, deleting data.
- Never put a key in code, chat or a commit, and never paste one for the owner.
- Write to the owner in short, simple words, with a picture.
- Build only what's in the plan. New ideas go into `docs/LATER.md`.

**Skills that help here:** supabase, animate, gestures, animation-performance, dataviz, test-driven-development, webapp-testing.
