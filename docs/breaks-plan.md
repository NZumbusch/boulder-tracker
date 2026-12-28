# Breaks in sessions (2026-12-12)

Nathan, during a long session: a pause should not just stop the clock. It should be kept (when, how long, why), breaks like dinner should be plannable with a note, and the AI coach should know about them and plan them.

## Decisions (survey, 2026-12-12)

| Question | Decision |
| --- | --- |
| Pause vs break | **One button**: Pause opens the break panel (timer, reason, note). Every pause of a minute or more is kept as a break. |
| Asking why | **Always ask**: resuming without a reason opens "Why the break?" (one tap, or Skip). A break that ended without one (the notification's Resume) is asked about when the session screen is next open. |
| Planned break's end | **Alert, you continue**: countdown with the note (and the meal plan's snack for a food break); at zero one buzz and "time to go on"; the next exercise starts when you tap; running over is fine and recorded. |
| What the AI sees | **Every break**: where, when, reason, minutes, planned or not, note - in Completed Sessions, behind the "Session notes" sharing switch. |

## Data (no version bump)

- `Workout.plannedBreaks` / `WorkoutTemplate.plannedBreaks`: `PlannedBreak { id, at, minutes, kind, note? }`; templates carry them onto every week's session.
- `Workout.breaks`: `SessionBreak { id, startedAt, minutes, at, reason?, note?, plannedId? }` - the breaks taken.
- `ActiveSession.openBreak` while paused (kept with the running session on the device).
- Optional fields only, so no data version bump: older app versions keep them untouched in the records they sync.

## Judgment calls

- **Placed by position** (`at` = items before it, a circuit counts as one), not by exercise id: template slots get new ids in every week (`generateWorkoutsFromTemplate`), and a position never lands inside a circuit. Positions are clamped when read, so deleting items can't break them.
- **Separate lists, not break "exercises"**: a break as a slot would need special-casing in ~60 files (load, adherence, counts, PDF, AI...), like test slots. As a list beside the exercises nothing that counts exercises changes.
- A pause **under one minute** is a breather: not recorded, not asked about. A planned break is recorded however short.
- Break time is never training time: the session clock stops (as before), so actual duration, load and the learned exercise times are unchanged.
- Pace: the planned length (`plannedDuration`) is wall-clock and includes the planned breaks; the exercises share what is left of it; the finish estimate adds the planned breaks still to come. The header reads "~1h 30m left + 30m break".
- Starting a planned break while already paused takes over the open break (its start time stays).
- Finishing during a break records the break as it stands.
- The AI change set: a SESSION's `"breaks": [{ "after", "minutes", "kind", "note" }]` (`after` = entries of "exercises" before it); a session edit's `set.breaks` replaces them, `[]` removes. The plan context shows planned breaks in the same shape. The Food coach also sees the food breaks of the last 4 weeks.
- The planned-break end alert: in the app a buzz and a message; in the background an Android notification on the session timer's loud channel (`scheduleBreakEndAlert`, its own reminder type `breakEnd` so the timer's scheduling never wipes it), scheduled when the app goes to the background during a planned break and taken back when it returns or the break ends. Follows the timer's "alerts in the background" setting; notification permission is asked on the first Start of a planned break.
- Updating mid-session is safe: the running session is kept on the device in the same shape, an old one has no open break (a session paused by the old version resumes without a question), and the updater only installs on a tap (after a safety backup). Tested in `sessionStore.test.ts`.

- **Shown in place everywhere a session is shown** (2026-12-18): the session view, its editor (tap a break to change it) and the live session draw each break between the items it sits between (`breaksAtPosition`, `InlineBreaks`); a finished session marks a skipped planned break "Not taken" and shows unplanned ones where they were taken. The PDF lists them the same way (`breakInWords`, unnumbered rows). Judgment call: the phase template editor keeps its list under the exercises - its drag-and-drop zone can't hold rows between the items, and each break there already says "after X".

- **The Time sheet lists breaks** (2026-12-22, Nathan: "otherwise it's nebulous where the time is going"): `paceBreaks` gives each break (planned: to come / under way / taken; unplanned: taken / under way) at its place; the sheet draws them between the rows, and a "Breaks" line totals time spent and planned time to come. They stay out of "Left", "Vs plan" and "Expected in total" (breaks are never session time); "Ends" includes them and says "with break" during a planned one.
- **Colour** (survey, 2026-12-22): a break under way is primary blue everywhere ("now"); orange only once a planned break is past its time (`openBreakOver`, `store.breakOver`), so orange keeps meaning "too long" as in the Time sheet's "+4m". An unplanned break has no time to run past and stays blue.

- **Sessions told to the plan coach after the fact** (2026-12-28, survey: "In the plan coach", "Unrated, you rate it"): a change set's `"logged": [{ "date", "startTime"?, "minutes" (start to finish, breaks included), "name", "notes"?, "place"?, "exercises", "breaks"?, "warmup"?, "replaces"? }]` (`CSLoggedSession`, applied after "weeks"). The planner builds a done session like Log a past session (`buildPastSession`): the values go to `logged`, `actualDuration` = minutes minus breaks, `loadFactor` 0 (unrated - the athlete rates it; the coach never writes ratings). Review section "Sessions you did". Judgment calls:
  - **Future refused** (`pastSessionProblem`): a day or time not yet past is an error on the item ("plan it under weeks instead").
  - **"replaces"** picks a planned session of that week (as a session match; the one on the same weekday wins a tie): the done session takes its id, so a stored planned row is replaced on apply and a projected one is no longer projected - the plan shows it done, not missed. In a week the same answer plans, the matched session leaves that plan. No match: a warning, logged as an extra session.
  - **A second log of the same name on the same day** is a warning, not an error (two sessions a day happen).
  - **Undo** takes back the sessions a change logged while they are unrated; once rated they are the athlete's and stay (`PlanUndoRecord.loggedIds`). The safety backup before an undo covers the rest.
  - **Break times are estimated** (`estimatedBreakStart`): only order and minutes are known, so a break's start is the session start + warm-up + the training before it (spread evenly over the items) + earlier breaks.
  - The prompt part (`LOGGED_RULES`) is sent when the request tells of a session done ("I did", "yesterday", "last Thursday", "log/add … session", German "gestern", "war ich"…; `contractFor`), like places; the full contract always has it.
- **Breaks added to a finished session by hand** (same day): the editor of a done session has Break in its add box (`TakenBreakSheet`: why - every reason, minutes, where, note); tapping a taken break changes or removes it; tapping a planned one marked "Not taken" records it as taken (keeps `plannedId`). `withTakenBreak` checks it like a planned break and keeps a recorded start unless the break moves. The training time is not touched (breaks are never session time).
- **Warm-up line on a done session**: "planned 10 min" only next to a recorded timeline (it shows the real time); a session logged afterwards has none, so its minutes read as done.

## Not verified

Headless only, like everything recent: not on a phone (haptics, the notification's Pause/Resume during a break, the app being killed during a break).
