# Live session UI review (2026-12-30)

Nathan: breaks should behave like exercises when editing and logging (they vanish in Edit, logging is different), and it
should be clear which exercise is running. Review of the whole live-session screen after the breaks, phases and
auto-start work. Screens checked headless at 400 px (focused, running, changeover with a break due, planned break under
way, after it, Edit).

## How it is built

- `ActiveSessionModal.svelte` (1,644 lines) holds the run list, the edit list, the circuit picker and about 15 sheets.
- Exercises are `workout.exercises` (circuits group them). Breaks are separate: `plannedBreaks` and `breaks` (taken),
  placed by a number `at` (items before them), shown between the items by `breaksAt(k)` / `takenAt(k)`.
- Five looks in one list: exercise card (solid, numbered pip), circuit card (left bar), break row (dashed, icon pip),
  unplanned break taken (a grey text line), warm-up card, and the running break as a big panel above everything.

## Findings

### Breaks are not items
1. **Edit hides every break.** The edit list renders only exercises; no break can be moved, removed or added there.
2. **Breaks don't follow the exercises (a bug).** `removeSlot`, `reorderSlots`, `regroupSlots`, `addSlot` never touch
   `at`. Remove or drag an exercise before a "Food break after Hangboard" and it now sits after something else. Making
   a circuit (several items become one) shifts every later break. Same in the session editor and for breaks taken.
3. **An unplanned break taken is a text line** ("Breaks: Rest 4m · 3m"): not tappable, can't be corrected or removed
   until the session is saved. A planned break taken can't be corrected either ("1m (planned 20)").
4. **Different verbs.** Exercise: Start · Pause · Finish · Skip · swipe · ↶ reopen · tap to edit. Planned break: Start,
   tap to edit, nothing else - no Skip, no swipe, no fix afterwards.
5. **The footer's Break ignores a due planned break**: it starts an unplanned one, and the planned one ends "not taken".

### Running vs next is unclear
6. **The exercise in focus and the running one look the same** (blue border, blue pip). Running only adds a small
   "⏱ 0:00" chip and turns the header dot green.
7. **A running break shows twice and competes**: the panel on top (with "Back to it"), the row in place ("Under way"),
   the next exercise still open with a big blue Start, and the footer's green Resume - four ways out of one break.
8. **Two primary buttons at once** when a break is due: the break's blue Start and the exercise's blue Start.

### Edit mode
9. **Can't add an exercise in Edit**: the add row has Circuit and Test; "Add an exercise" lives in the ⋯ menu, which
   Edit replaces with Done.
10. Edit doesn't show which exercises are done or skipped.

## Proposal

**Data: keep `at`, keep it right.** No migration and no change for the AI, sync or analytics: every list change goes
through one pure helper that works on the merged list (items and breaks in order) and writes the new `at`s back.
Reorder, remove, add and make/undo a circuit keep each break next to what it was next to, in the live session and the
editor (planned and taken breaks).

**One list, one row shape.** Everything in the session list - warm-up, exercise, circuit, break (planned, under way,
taken, unplanned) - is a card with the same parts: status pip · name and one line · time · one trailing action. Breaks
keep their icon and a quieter tint, not a dashed outline. An unplanned break taken becomes a real row.

**Clear states, one colour each:**
| State | Pip | Card |
|---|---|---|
| Next (in focus, not started) | number | outlined, open, Start |
| Running | ▶, pulsing | filled accent, big clock in the card |
| Paused (by hand) | ❚❚ | outlined, Resume |
| Done | ✓ | flat, ↶ |
| Skipped / not taken | – | flat, ↶ |
| Break running | its icon | blue, orange once over (as chosen) |

**Breaks with the same verbs:** planned break - Start, Skip (swipe left too), tap to change; taken - tap to change
minutes, reason, note or remove (the editor's sheet, now also live); ↶ on a skipped one. The footer's Break starts the
due planned break.

**The running break lives in place:** the break's own card opens (countdown, reason chips, note, Back to it), scrolled
into view; the next exercise folds to one line. One way out on the card, the footer's Resume does the same.

**Edit shows everything:** breaks are rows with a drag handle and delete; the add row has Exercise · Circuit · Break ·
Test; done and skipped exercises show their ✓ / –.

**Code:** split the screen into `SessionList` (run), `SessionEditList`, `ItemCard` (the shared row), `BreakCard`, so
the 1,644-line file stops growing. The session editor uses the same row and helper.

## Nathan's answers (2026-12-31)

- Running exercise: **green + a pulsing ▶** and a big clock on its card; next-up stays blue.
- Running break: **in place** - its own card opens; the next exercise folds to one line.
- Footer Break while a planned break is due: **starts the planned one**.
- Scope: **the full thing** - "approach it with as close a clean sheet mindset as can be with the functionality staying
  and the good parts remaining, but put a focus upon good UX and not keeping old messes."

## Judgment calls

(logged as the work goes)

- **Going on past a planned break skips it.** Starting or logging an exercise that comes after a break still pending
  marks the break skipped (a toast with Undo says so). Otherwise the break stayed "due" behind you for the rest of the
  session. A skipped break is no longer due and doesn't count as "to come" in the time left.
- **Auto-start waits while a planned break is due.** The break is what comes next; starting the next exercise by
  itself would skip it without you asking. Start the break, skip it, or start the exercise by hand.
- **One filled button at a time.** While a break is due, the next exercise's Start turns quiet; while a break runs,
  the footer says "Back to it" (as the break's row does) but stays quiet, because the row has the filled one.
- **No swipe right on a break.** Swipe left skips a planned one, like an exercise. "Done as planned" means little for
  a break you didn't take, so there's no right swipe.
- **A break never splits a circuit.** Dropped between two members of a circuit (Edit, Reorder), it goes after the
  circuit. A taken break that belongs to a plan moves with its plan.
- **The break under way stays put in Edit.** It has no handle and no delete; it stays next to the exercise it follows.
  An unplanned one under way isn't a row in Edit, only a line saying it stays where it is.
- **A break at the start stays at the start.** When exercises move, a break before the first item stays first (this
  was already `relocateBreak`'s rule; Edit keeps it).
- **The warm-up row only shows if something is planned** (minutes or notes). Otherwise the header's "Warm-up" says
  it, and starting the first exercise ends it, as before.
- **Out-of-turn circuit start.** A circuit that isn't next has a small ▶ at its right to start it anyway, as the old
  card did; the one whose turn it is has the full Skip all · Start circuit.
- **Icons offline.** The old break panel's icon is gone from the bundle. The icon API host isn't reachable from the
  build sandbox, so the bundle was pruned to the icons the source names (same result the generator gives for a
  removal); no icon was added.

