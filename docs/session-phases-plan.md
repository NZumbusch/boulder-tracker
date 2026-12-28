# Session phases: warm-up, exercises, changeovers (2026-12-16)

Nathan: there was no "between exercises" - finishing one started the next, so warm-up, changeovers and rests were counted as exercise time. He asked for a way to start, pause and finish exercises one by one, and to see which one is active.

## Decisions (survey, 2026-12-16)

| Question | Decision |
| --- | --- |
| When does an exercise start? | **Hybrid**: on Start (or opening its timer / a circuit). Also the first one: starting the session starts the warm-up, not an exercise. Finishing an exercise you never started still works (see credit below). |
| Warm-up | **A warm-up step** with notes that the AI coach and the planners write, so warm-up "exercises" are no longer needed. |
| Pause | **Two levels**: the pause on the exercise card stops that exercise (the session runs on, as a changeover); the footer Pause is the session break (`breaks-plan.md`). |
| Extras | All four: a state word in the header, the recorded timeline, a planned changeover, the timeline view of a finished session. |

After the survey Nathan asked for the rest to be decided without him, keeping the screens clean.

## Model (no data version bump)

- `ActiveSession.activeSlotId` (the running exercise, `null` = none), `warmupDone`, `segment` (the open stretch: `warmup | exercise | changeover | break`, with `since`).
- `Workout.segments: SessionSegment[]` - the closed stretches, saved with the session. Under 5 s are dropped, same-kind neighbours merge.
- `Workout.warmup { minutes?, notes? }` and `Workout.changeover` (minutes), also on `WorkoutTemplate`; templates copy them onto every week's session.
- All optional, so no version bump. A running session saved by the previous version (no `activeSlotId`) migrates with the exercise in focus running and the warm-up done, so an update mid-session changes nothing.

## Judgment calls

- **Clean card**: only the buttons that fit the state - not started: Skip · (Timer) · Start; running: pause · (Timer) · Finish exercise; paused: Finish · Resume. The exercise clock chip shows only once it was started.
- **Header, no new row**: the phase is a small prefix in the title line ("Warm-up 3:10", "Changeover 1:02", "Break", "Cool-down"); a running exercise is just a green dot. At 320 px the session name truncates, which is fine - the phase is the live information.
- **Warm-up card only when planned**: without a plan the header word is enough. Done (or starting an exercise) ends it; it then shrinks to one line "Warm-up 12m of ~15m".
- **Changeover is per session, with a default** (Settings → Live sessions → Changeover, 2 min). No per-exercise override: it would add a field to every exercise for a few seconds of accuracy.
- **Credit for a forgotten Start**: an exercise finished without Start gets the time since the current stretch began, less one changeover. It is better to count a little rest as exercise than to lose the exercise's time.
- **Cool-down**: after the last exercise the stretch stays a `changeover` in the data; only the header says "Cool-down". A separate kind would add a segment type for no analysis value.
- **Restart**: starting a session again that already has logged exercises skips the warm-up.
- **Pace**: the exercises keep their own planned times; Warm-up and Changeovers are their own lines in the Time sheet (planned warm-up minutes; changeover × gaps between items, plus the slack of a set `plannedDuration`).
- **Length estimate**: a session without `plannedDuration` adds warm-up + changeovers + planned breaks to its exercises.
- **Timeline view**: one bar (tap a stretch to read it) and one line of totals, under the ratings of a finished session; nothing shown for sessions recorded before this change.
- **AI**: change sets take `"warmup"` and `"changeover"` (session and `set`, `null` removes / returns to the default); the prompt says to write the warm-up there, not as exercises; recent sessions carry `timeSplit` (warm-up / exercises / changeovers / breaks minutes).

- **The next exercise starts by itself** (2026-12-28, Nathan: "I often forget to start the next exercise... a bunch of minutes on changeover, not enough on exercises"; survey: "After the changeover" as default, the warm-up as its own setting, off). Settings → Live sessions → Between exercises: *Start the next exercise* - Off: I tap Start / After the changeover (default) / Right away - and *End the warm-up by itself* (off). `autoStartDue` (pure) says which and when; the store checks every tick and after every change. Judgment calls:
  - **Which**: the exercise in focus (what "Next: X" names) - picking another first changes what starts.
  - **From when it was due**, not from the tick that noticed: back from the background 7 minutes in, the changeover is the planned 2-3 and the rest is the exercise's.
  - **The changeover counts from the last log or skip** (`settledAt`), or from a resume after a break - not from a hand pause long before.
  - **A buzz and "X started" with Undo** wherever you are. Undo gives the time back to the changeover (or warm-up) - or, if anything was entered on the exercise since, only pauses it so nothing is lost.
  - **A hand pause holds it** (`autoStartHeld`, kept with the running session): pausing an exercise (helping someone, a phone call) means "not now", so nothing starts by itself until one is started, logged or skipped. The same after Undo.
  - **Right away** starts the next one the moment one is logged; also after a resume.
  - **Warm-up**: only with its setting and planned minutes; the minutes before a break count. Ended by hand ("Warm-up done"), the changeover rule takes over.
  - The forgotten-Start credit stays for Off (and for a log before the changeover is up).
  - Settings got a list kind for tunables (`choices` on a number entry, a select under its label); the weekly check-in day uses it too.

## Checks

- Unit: `phases.test.ts`, `warmupAI.test.ts`, `slotClock.test.ts`, `sessionPace.test.ts`, `sessionStore.test.ts` (auto-start with fake timers).
- Headless: `scripts/headless/phases-e2e.mjs` (light 400 px, dark 320 px, 820 px: 26 checks each), `breaks-e2e.mjs` again; `autostart-e2e.mjs` (18 checks: the setting, the start after the changeover from when it was due, the toast and Undo, the hold, right away, off, the warm-up).

## Not verified

Headless only: not on a phone (the notification text per phase, killing the app mid-changeover, updating mid-session on the device).

## Survey 3 (2026-12-18)

Nathan chose: the Log-as-planned text as a first-3-times hint; compact value lines in the planned view too (the editor keeps boxes); a finished session's time chip edits `actualDuration` and recomputes the load from the rating (`retimedLoad`; unrated stays unrated); the ring reads 0m / 12m / 1h05.
