# UX overhaul plan (2027-01-02)

The plan that follows the senior UX review of a real backup (the review itself quotes private data and lives only in
`stuff/`, git-ignored). Every finding of that review is mapped to a work item here; the matrix in §9 proves coverage.
Nathan's decisions came from an up-front survey (§1). Judgment calls I made are in §2 - each can be overruled before
its stage starts.

Rules that hold for every stage (from `CLAUDE.md` / `HANDOVER.md`): tests first, one commit per concern, `npm test`
+ `npm run check` before every commit, `npm run build` before pushing; a push to `main` ships to Testing devices, so a
stage is pushed only when it is complete and Nathan says so; new sheets call `backWhile`, new settings go through the
registries, `npm run icons` after a new icon, weeks are read with `getWorkoutsForWeek`; nothing is claimed about a
phone that was only seen headless.

---

## 1. Decisions (survey, 2027-01-02)

| # | Question | Nathan's answer |
|---|---|---|
| D1 | Taste calls | Cut the unnecessary settings (decide one, delete the other). Advanced users get a **settings file** (a text/JSON file editable like VS Code's `settings.json`) holding everything - *if that is not too much effort; skip it otherwise*. |
| D2 | Load on screen | Rated load for done sessions, planned load (same scale) for planned ones. The logged-values estimate leaves every screen. |
| D3 | "% of the plan" | Training minutes done ÷ planned minutes. |
| D4 | Skipped sessions | **Count as not done** everywhere (shown as "skipped", but in the denominator). |
| D5 | Home | Today hub + one-line summary rows. |
| D6 | Readiness | One line inside the Today card; the big ring goes. |
| D7 | + buttons | One + per screen with a context default; long-press for the rest; section/header +s and the rail's hamburger go. |
| D8 | Plan top bar | Segmented **Weeks \| Calendar**; Phases a labelled button; AI and gear stay icons. |
| D9 | Logging | One Log sheet with four entries (Start live · I just did it · As text · Earlier), all ending in the same rating screen; the plan coach uses the same save path. |
| D10 | Rating | RPE + all four areas **required**, all **unset** at the start (no default 5). |
| D11 | Empty areas | n/a - areas stay required. |
| D12 | Old back-filled dates | Sessions whose completion day differs from their planned day get the **completion day**, silently. |
| D13 | Categories | One training **quality** + **area weights** (fingers/arms/core/whole body, 0-3) per exercise; Free Bouldering takes both from its kind; groups stay as folders. |
| D14 | Problem log | Build it. Per-gym grade scales with a **Font map** set once per gym; outdoors and boards in Font. Only problems you choose to add (no warm-ups); result = flash · sent · close (one move off) · all moves in parts · high point x/y; style tags; unsent problems stay open as projects. **Boards too**: a board problem by name, board type and the angle(s) worked, same tags; no links. |
| D15 | Places | Ids + short display names + aliases; sessions, sends and weather point at the same place. |
| D16 | Day status | Build (sick · travel · busy/exam · rest); a pain issue that is really an illness can be turned into sick days. |
| D17 | Coach | One Coach surface with a context chip. **Copy-paste stays the primary path**; direct AI secondary. |
| D18 | Share target | Yes: Boulder Tracker appears in Android's share sheet for JSON/text and opens the Coach's review step. |
| D19 | AI text length | Prompt guidance only (no trimming, no rejection) - the UI copes with long text. |
| D20 | Prompt size | Presets (Quick / Normal / Deep) per request; the individual switches stay under Advanced. |
| D21 | Garmin raw archive | A **separate synced file**, out of the main sync doc and normal backups. |
| D22 | Week labels | Dates + phase week ("Mar 7 – Mar 13 · Power wk 2/4"); ISO week only as a small label in Plan and in AI prompts. |
| D23 | Spelling | British. |
| D24 | Never-done sessions | Quiet note in Plan after 4+ misses in a row, with Drop · Move · Make optional; the coach sees the pattern. |
| D25 | Done on another day | On the day done in both views; the planned day shows a faint "moved to Sat". |
| D26 | Long changeovers | A long changeover was already the **next** exercise: count it towards the next one. |
| D27 | Goals | Edited on the Phases page; in Plan a goal is a bar on its days; Home's summary row counts down. |
| D28 | Tests | Each test type names its exercise; the exercise's progress chart shows test results as marked points. |
| D29 | Wide screens | Yes, as a late stage. |
| D30 | Colours | Phases get their own palette; green/amber/red stay for status; existing phases are remapped once. |

Decided earlier, not reopened: past sessions keep their load (load-model plan, call 1); saving a new session needs
the overall rating (call 4).

## 2. Judgment calls made for this plan (overrule before the stage starts)

1. **Area ratings as chip rows, not sliders.** D10 wants them unset; an unset slider has no honest look, a 1-10 chip
   row (like the RPE row) does. Save stays disabled until all five are answered; the sheet scrolls to the first gap.
2. **Session name leaves the rating sheet** (it is renamed in the editor/viewer). A rating is not the place to
   rename; the sheet gets shorter.
3. **RPE 9's label** becomes "Very, very hard" (8 stays "Very hard +"), so no two buttons read the same.
4. **Long changeover threshold**: 5 minutes, a tunable (`session.longChangeoverMin`, file-only per D1). Applied on
   read to every stored timeline, old ones included - nothing is rewritten; the recap, pace, learned durations and
   the time bar all read one pure function.
5. **Skipped in the Done vs Missed card** stays its own colour, but the % becomes done ÷ (done + missed + skipped),
   and the "don't count against you" sentence goes.
6. **Streak** stays, labelled "weeks in a row with a session", and moves away from the done % so they don't read as
   a contradiction.
7. **Bottom bar**: its centre + becomes the screen's one + (context default per D7). On Plan it adds to the selected
   day; elsewhere it opens Log.
8. **Dates** follow the device locale everywhere; forced `en-GB` in alerts and the plan-B hint goes.
9. **Housekeeping alerts** (no backup, metric gaps) move from Home to Settings → Data, with one "Needs a look" row on
   Home when one is older than its threshold.
10. **Board projects** are keyed by board type + problem name (not by gym), so a board problem shows up wherever that
    board is.
11. **Garmin archive file**: per device (`garmin-<device>.json`), rows deduplicated by their existing key, merged like
    the main doc; backups exclude it by default and gain an "Include Garmin archive" switch.
12. **Settings file format**: JSON with only non-default values (like VS Code), validated through the same repair as
    the preferences (`preferences/migrate.ts`); invalid keys are reported, not applied. Optional stage (D1).
13. **Phase palette**: 8 hues outside green/amber/red (teal, indigo, violet, slate, sky, fuchsia, cyan, stone),
    stored as palette keys; old Tailwind class strings map once.
14. **Legacy load signal**: charts and the load info sheet say "sessions before 2 Jan 2027 use the old formula"; no
    conversion (per the earlier decision).

---

## 3. Target model in one page

- **Numbers** come from one place, `lib/metrics`: `sessionFacts(w)` → outcome (done · skipped · missed · upcoming),
  the day it happened, minutes (actual, planned), load (rated, planned), phase; `weekFacts(weekId)` →
  counts, minutes done/planned, % of plan (minutes), load done/planned, load ratio. It knows Plan B, imports-as-done,
  projected sessions and the legacy load. Cards only format.
- **Sessions** have `name`, `day` (when it happened, YYYY-MM-DD) + `startTime`, `completedAt` (the save moment), no
  `blockId` (the phase is read from the day).
- **Exercises** have one `quality` and `areas` weights; `group` is a folder; Free Bouldering reads both from its kind.
- **Places** have ids, a short name, aliases, a kind, and (gyms) a grade scale with a Font map.
- **Problems** (new table): place or board, name, grade (scale + value), style tags, angle(s) for boards, and attempts
  per session with a result; open until sent.
- **Day status** (new table): day → sick · travel · busy · rest, with an optional note.
- **Home** = Today (session + readiness line) · Check in (pain, weight, habits) · This week · Needs a look · summary
  rows.
- **Log** = one sheet, four entries, one rating screen.
- **Coach** = one surface with a context chip; copy-paste first; share target on Android.
- **Settings** = the essentials in the UI; everything else in Advanced / the settings file.

---

## 4. Stages

Each stage lists its items (→ finding ids from the review, see §9), the tests that come first, and how it is checked.
Sizes: S ≈ a day, M ≈ 2-4 days, L ≈ a week.

### Stage 0 - Groundwork (no visible change except bug fixes) · M

| Item | What | Findings |
|---|---|---|
| 0.1 | **Formatting**: `formatDay`, `formatDayRange`, `formatMinutes`, `formatWeekLabel` (D22) in `lib/format/`; every component and lib file switched; forced `en-GB` removed; PDF keeps its own layout but calls the helpers. A test greps components for hand-built `" min"` and `toLocaleDateString`. | A2, A4, E6, G10, I4, §2.6 |
| 0.2 | **Dialog primitive**: one `Dialog`/`Sheet` layer (z order from a stack, not class names), registering with `backWhile`; the 7 sheets outside `Sheet` moved onto it; `dialogLayer.ts` owns Escape (fixes Escape closing the viewer *and* leaving the tab). | C7, I1 |
| 0.3 | **Metrics layer** `lib/metrics` (§3) with tests per rule, plus a **consistency test**: for a fixture week, Home (This week, Block card, Recap), Plan list, History, the viewer and Analytics get the same numbers from it. | A1-A3, A8, §2.1 |
| 0.4 | **No hidden registries**: `learnedDurations`, `doneByImport`, `paceSettings`, `autoStartSettings` become explicit inputs of the metrics/session functions (the App effects go). | I2 |
| 0.5 | **British spelling** pass (Organise/Analyse/colour), plus a word list test for user-facing strings (`Analyze`, `Organize`, `color` in text). | B4 |

Check: tests, svelte-check, the real backup through `realBackup.private.test.ts`, a headless Escape check.

### Stage 1 - Numbers agree · M

| Item | What | Findings |
|---|---|---|
| 1.1 | **Load (D2)**: done = rated, planned = planned; Block card bars and readout, Plan list rows and section total, viewer header, week recap; "pts"/"points" → "load"; the "rest of the week" finding uses planned load directly (no `ratingScale` footnote; `ratingScale` removed if nothing else needs it). | #1, A1, B5 |
| 1.2 | **% of plan (D3)** = minutes done ÷ planned: This week, Block card, recap, viewer's "Against the plan", AI weekly history line. | #1, A1 |
| 1.3 | **Adherence (D4)**: one definition in `metrics` (skipped = not done); Progress, Done vs Missed (copy changed), findings, recap, AI missed-sessions line; every figure states its window ("last 4 weeks: 9 of 12"); streak relabelled (§2.6). | #2, A3 |
| 1.4 | **Week labels (D22)**: dates + phase week in Home header, This week, Recap, Block card, AI week pickers (custom picker instead of truncating native selects), findings ("week 04" → dates); calendar header uses the ISO week-year; ISO week small in Plan. | #6, A4, G4 |
| 1.5 | **Readiness copy**: stale inputs say when the last reading was ("no sleep or HRV since Mon 14 Mar"), "never had data" stays separate; the headline = the biggest deduction; "load (ACWR)" → "load ratio"; a small "custom model" mark when model tunables differ from defaults. | #7, A5, B8, H3 |
| 1.6 | **Wellness ranges**: bounded metrics (Body Battery, sleep score, stress) use p10-p90 of the baseline window, clamped to the scale. | A6 |
| 1.7 | **Durations and times of done sessions**: Plan list, Log tab list and Today show actual minutes and the real start; "planned" only in comparisons (calendar keeps "95 min (90 planned)"). | A2, A8 |
| 1.8 | **Phase from the day** everywhere (History label and filter, Block review, AI history) via `phaseOnDay`; `blockId` no longer read (dropped in stage 7). | #8, F3 |
| 1.9 | **Legacy load note** in the load info sheet and on charts spanning 2 Jan 2027 (§2.14). | §3 legacy scale |

Check: the consistency test, the private backup test (numbers per week printed and compared by hand once), headless
Home / Plan / History / Analytics at phone size.

### Stage 2 - Words and small UI fixes · M

| Item | What | Findings |
|---|---|---|
| 2.1 | Home pencil "Quick log" → **"Log…"**; viewer "Quick log" → **"Log as text"** (becomes an entry of the Log sheet in stage 5). | #5, B1 |
| 2.2 | Nav "Log a workout" → **"Log"**. | B2 |
| 2.3 | **"Phase"** everywhere: Plan bar ("Phases"), Home row, History filter, settings hints, glossary; "block" out of the UI. | B3 |
| 2.4 | **Planned-value labels per exercise type** ("12 problems", "RPE 6", "2 × 20 s" for holds) instead of raw value-def names ("cadence", "difficulty/rpe"). | B6 |
| 2.5 | **Area names**: "Fingers · Arms · Core · Whole body" with the same letters and colours in History, rating, fatigue, Home. | B7 |
| 2.6 | "not saved yet" removed from Plan rows. | B9 |
| 2.7 | **Notes fields named** "Name", "Plan", "How it went" in editor, viewer, live session and rating (data rename in stage 7). | B10 |
| 2.8 | Tests: one verb, **"Record a test"** (Plan, Log, the Log… sheet, aria). | B11 |
| 2.9 | Rating sheet title "How was it?", button "Save"; RPE 9 label (§2.3); "on the clock" only when a live clock ran. | B12, #10, D4 |
| 2.10 | **Pain buttons**: neutral idle style for all four; fill + ring only on the chosen one. | #12, G1 |
| 2.11 | **Year grid**: year badge outside the cells, week numbers on hover/long-press and for the current week, a legend that wraps instead of truncating. | #6, G2 |
| 2.12 | **Weather/Crags offline**: one line "Weather offline · Retry". | G5 |
| 2.13 | **Metrics with a source** (Garmin/Health Connect): "from Garmin · last 14 Mar" and "Import" instead of "Log today"; one "Garmin data is 3 days old" alert instead of one per metric. | G6, §3 Garmin stale |
| 2.14 | **Habits pitch** leaves Home (goes to Get started); the habits card shows only with habits set up. | G7 |
| 2.15 | **Alerts**: no "Note:" prefix for screen readers; the count covers what is shown; housekeeping moves (§2.9). | G11 |
| 2.16 | **Findings**: hide moves to a long-press / "…" menu; one icon per row at most. | E1 |
| 2.17 | **Best sessions** copy: one plain sentence each, no "-0 %". | E2 |
| 2.18 | **Training Days heatmap** follows the screen's range (own switch removed); legend in load words ("light · moderate · hard · very hard days"). | E3 |
| 2.19 | **Pain timeline** names wrap to two lines; issue names get a short label field. | E4 |
| 2.20 | **Session viewer**: the log hint shows once (then a setting-free "?" explains it); one value style (one line, tap to expand); notes clamp to 3 lines with "more". | D1 |
| 2.21 | **Week note**: read mode (paragraphs, lists) with Edit; Clear moves to the "…" menu; edit in a full-height sheet. | D6 |
| 2.22 | **Settings root** is a top-level screen (no back arrow from a tab), highlighted in the rail/drawer. | C5 |
| 2.23 | AI Coach tab labels short enough not to truncate at 360 px. | G4 |

Check: headless at 360/400 px light and dark; a11y snapshot of Alerts and the pain buttons.

### Stage 3 - Plan and navigation · M

| Item | What | Findings |
|---|---|---|
| 3.1 | **Segmented Weeks \| Calendar** under Plan's title; "Phases" a labelled button; AI and gear icons stay. | C4 |
| 3.2 | **One + per screen (D7)**: `fabFor` becomes the only source; Plan's section +, the calendar header + and "Plan a session" on the Log tab go; long-press menu (log · add to plan · record a test · timer); the rail's hamburger goes (drawer only on phones). | C2 |
| 3.3 | **Goals (D27)**: add/edit on the Phases page; goal bars in Plan on their days; the Goals card leaves Plan; Home row "Next goal · in 12 days". | C6 |
| 3.4 | **Done on another day (D25)**: Weeks list and calendar show a done session on the day it happened; the planned day shows "moved to Sat" (faint, tap goes to it). Uses `day` once stage 7 lands; until then the completion date. | D7, §3 dates |
| 3.5 | **Never-done signal (D24)**: `lib/planning/neverDone.ts` (missed ≥ 4 in a row per template/name), a quiet line in Plan with Drop · Move · Make optional; the AI prompt's missed line names the pattern. | §3 never done |
| 3.6 | **Phase palette (D30)**: palette keys, mapping from the stored class strings on read (written in stage 7); session colour and status colours untouched. | G3, F6 |

Check: headless Plan in both views; a touch script for long-press; the never-done rule unit-tested on fixtures and
counted on the private backup.

### Stage 4 - Home as a Today hub · M

| Item | What | Findings |
|---|---|---|
| 4.1 | **Today card**: today's session (start, length, place, ▶ Start / Log), a readiness line ("Ready 78 · fingers tired · no sleep since 14 Mar"), tap for the breakdown sheet (the old "Why this score"). Rest day: readiness line + "Nothing planned · Log". Decision D6. | #4, C1 |
| 4.2 | **Check in** strip: open pain issues (one chip each, the four answers in a popover), bodyweight, habits (when set up), day status (stage 8). | C1 |
| 4.3 | **This week**: day strip, done/planned, minutes, load, ratio (from `weekFacts`). | C1 |
| 4.4 | **Needs a look**: at most 3 items, only when something does (recovery, pain, trip conflicts, stale data). | C1, G11 |
| 4.5 | **Summary rows**: Week recap · Phase · Next goal · Progress · Recent activity · Weather & crags - one line each with the key number, tap opens a sheet (the old card content). | #4, C1 |
| 4.6 | **Home settings** shrink to order + on/off of rows; `homeCollapsed` and the collapse UI go; per-card details that no longer have a place are dropped (migrated in `preferences/migrate.ts`). | C1, H1 |
| 4.7 | Tour steps, screenshots for the tour, Get started adjusted. | G9 |

Check: headless with the example data and the real backup (both layouts), 360 px, dark; new-user Home.

### Stage 5 - One logging flow and the rating screen · L

| Item | What | Findings |
|---|---|---|
| 5.1 | **Log sheet (D9)**: Start live (a planned session or empty) · I just did it (pick the planned session → as planned, or adjust values in the form) · As text (the quick-log language, with its help inline) · Earlier (a day picker in the device's date format, then the same as "I just did it"). Opened by the + and by "Log" in the viewer/Today. | #9, D5 |
| 5.2 | All four end in the **same rating screen**; the editor's "Complete" and the plan coach's "log sessions you already did" call the same save path (`logSession()` in `sessionActions`). | #9, D5 |
| 5.3 | **Rating screen (D10, §2.1-2.2)**: training time (with "on the clock" only after a live session), RPE row, four area chip rows unset and required, how it went, pain check (stage 2 buttons), places chips; session name removed; load shown as soon as RPE + time exist, near the top. | #10, D4 |
| 5.4 | Back-filled sessions store the chosen day (the completion timestamp stays `completedAt` after stage 7). | F2, §3 dates |
| 5.5 | Legacy `'New Default Workout'` name handling removed. | F11 |

Check: unit tests for the save path (every entry produces the same stored shape); headless run of each entry on the
example data; the guard (`guardWorkouts`) still refuses un-logging.

### Stage 6 - Live session · M

| Item | What | Findings |
|---|---|---|
| 6.1 | **Long changeovers (D26, §2.4)**: a changeover longer than the threshold counts towards the **next** exercise in the time bar, pace, learned durations and the recap (pure, on read). | D2 |
| 6.2 | **One primary action**: only the running/next item has a filled Start; circuits' ▶ become quiet until they are next. | D2 |
| 6.3 | **Compact "Next" card**: values in one line, note clamped, "How to" folded. | D2 |
| 6.4 | Split `ActiveSessionModal.svelte` (1,616 lines) into the run list, the edit list and a sheet host, with no behaviour change (the headless e2e scripts as the guard). | I3 |

Check: `session-rows-e2e.mjs`, `autostart-e2e.mjs`, `breaks-e2e.mjs`; unit tests for 6.1 on recorded timelines.

### Stage 7 - Data 3.41 (one bump for every model change) · L

One migration step `3.40 → 3.41` with a sub-function per concern, each tested on its own and together from the old
fixtures and the real backup (private test). Sync upgrades older device docs through it (`upgradeDoc`). Every device
must update before Drive sync resumes - say so in the release note.

| Item | What | Findings |
|---|---|---|
| 7.1 | `Workout.name` (from `notes`), `notes` dropped; 60 call sites moved. | F1, B10 |
| 7.2 | `Workout.day` (YYYY-MM-DD) + `completedAt` (the old `date`); planned day stays `weekId + dayOfWeek`; existing done sessions get the completion day (D12). | F2, D7, §3 dates |
| 7.3 | `blockId` dropped (phase from the day). | #8, F3 |
| 7.4 | Test slots: `kind: "test"` + `benchmarkTypeId` instead of `typeId: "test"` + a copied name. | F4 |
| 7.5 | Exercise **quality + area weights** (D13): categories map to qualities with default weights; Board Session, Spray Wall, Campus, hangs → fingers 3; Free Bouldering reads `boulderKind` (limit → power, fingers 3; volume → capacity; flash/social → technique); `analyticsCategories` become the quality list (ids kept). | #3, A7, F7, §3 free bouldering |
| 7.6 | **Places** (D15): `id`, `shortName`, `aliases`, gym `gradeScale` (font · V · levels with labels) + `fontMap`; sessions, templates, sends point by id; sends' crag names matched to places by name/alias, unmatched ones become places. | F5, §3 places |
| 7.7 | **Problems** table (D14): `{ id, placeId | board, name?, grade: {scale, value}, tags[], angles[], attempts: [{ workoutId, day, result, highPoint? }], sentOn? }`. | D3 |
| 7.8 | **Day status** table (D16); a pain issue marked as an illness converts to sick days over its span (its logs kept in a note); the update asks which, if any. | §3 day status |
| 7.9 | Test types get `exerciseTypeId` (D28), matched by name where obvious, otherwise left for the user. | E5 |
| 7.10 | Phase colour → palette key (D30). | F6 |
| 7.11 | `prescribed.plannedLoad` and empty `notes` no longer stored per slot (computed on read). | F8 |
| 7.12 | **Garmin archive** moves to its own synced file (D21, §2.11); backups leave it out unless asked. | F10, §3 archive |
| 7.13 | **Device-local settings** (calendar write, device calendar, Health Connect, Strava, sync choices, tour/pace flags) get a device-settings record in backups, marked device-only on restore. | F9 |
| 7.14 | AI contract (`changeSet.ts`, `changeSetPrompt.ts`, tests keeping field lists in step): `name`, day status, place ids by short name/alias, qualities, problems in the prompt, brevity guidance (D19). | F1, D19 |

Check: migration tests (counts, references, invariants), sync upgrade tests with a 3.40 doc, the private backup
through the real startup migration headless, a restore of a 3.40 backup.

### Stage 8 - Features on the new model · L

| Item | What | Findings |
|---|---|---|
| 8.1 | **Library**: one screen, filter chips by quality, folders (groups) as sections, area weights editable per exercise; the "Library \| Analytics categories" split goes. | H4, F7 |
| 8.2 | **Findings and Training Mix** read qualities and area weights ("No finger loading for 18 days" counts boards and limit bouldering); the mix shows qualities. | #3, A7 |
| 8.3 | **Places UI**: short name, aliases, gym grade scale with its Font map; Crags/Weather use short names. | §3 places, G5 |
| 8.4 | **Day status UI**: set from the week strip, the calendar and Check in; readiness and the Coach read it; Plan shows the day tinted. | §3 day status |
| 8.5 | **Tests linked to exercises**: the exercise progress chart marks test results; the Progress row names both. | E5 |
| 8.6 | **Problem log (D14)**: "+ Boulder" on climbing exercises (and in the rating screen for sessions logged afterwards): grade chip in the place's scale (boards: Font + angle), result, optional tags; open projects of this place/board listed at the top with one-tap progress; a grade pyramid per session and over time (per gym in its scale, combined via the Font map, marked ≈); the Sends chart shows indoor sends beside outdoor ones; the Coach sees projects and recent results. | D3, §5.4 |

Check: unit tests (scale conversion, project state, pyramid), headless logging of a board and a gym problem, the
private backup (no problems yet - checks the empty states).

### Stage 9 - One Coach · M

| Item | What | Findings |
|---|---|---|
| 9.1 | **One Coach surface (D17)**: sparkles on every main screen and on sessions/findings/activities open the same sheet with a context chip ("About: this week / this session / this finding / food / library"); the five tabs become request types inside it; one reply path; one "what the coach changed" list (the existing change log). | C3 |
| 9.2 | **Copy-paste first**: Copy prompt / Share as file / Paste reply / Open a reply file as the main path; direct AI as a secondary button when configured. | C3, D17 |
| 9.3 | **Prompt presets (D20)**: Quick / Normal / Deep per request with the size shown; the switches under Advanced. | §3 prompt size |
| 9.4 | **Share target (D18)**: Android intent filters (`ACTION_SEND` for `application/json` and `text/plain`, `ACTION_VIEW` for `.json`), the page reads the shared text via the deep-link plugin and opens the Coach's review step. | D18 |
| 9.5 | Brevity guidance in every reply contract (D19); the UI's long-text handling from stage 2 covers the rest. | §2.5 |

Check: prompt tests (field lists, presets' sizes on the example data), headless Coach flows. **9.4 cannot be compiled
or run in the cloud session** (no Android SDK): it needs a build and a share from the Claude app on the phone.

### Stage 10 - Settings diet · M

| Item | What | Findings |
|---|---|---|
| 10.1 | **Taste toggles decided and removed (D1)**: card style (soft, no raised/flat switch - Nathan's choice), week grid, week list on phone (off - his choice), phase strip/tint, pills vs list, category colours, event edges, plan high contrast (the contrast theme stays), chart styles with one clear winner. Each removal migrates the stored preference away. | #11, H2 |
| 10.2 | **Tunables** leave the normal UI except the handful that change what you see daily (units-like choices, reminders); the rest are in Advanced / the settings file. Training model's two resets become one at the bottom. | #11, H1, H3 |
| 10.3 | **"You changed"** list at the top of Settings with per-item reset. | #11 |
| 10.4 | **Settings file (D1, optional)**: Settings → Advanced → "Edit settings file": the non-default values as JSON in a monospace editor, Save validates through `preferences/migrate.ts` and reports unknown/invalid keys; export/import reuse `buildSettingsFile`/`parseSettingsFile`. Skip if it grows past ~2 days. | D1 |
| 10.5 | Settings search, page reset registry and the "every setting has a page" test updated. | H1 |

Check: preference migration tests (every removed key), headless Settings walk.

### Stage 11 - Wide screens · M

| Item | What | Findings |
|---|---|---|
| 11.1 | Home in two columns (Today + Check in left, week + rows right) from ~900 px. | G8 |
| 11.2 | History master-detail (list + session viewer in a pane). | G8 |
| 11.3 | Analytics as a card grid. | G8 |
| 11.4 | Rail without hamburger (3.2), Plan calendar unchanged. | C2 |

Check: headless at 820×1180, 1024×768, 1366×768, 850×390.

### Stage 12 - Docs, policy, release · S (and at the end of each stage)

Release notes per stage (`releaseNotes.ts`), `Changelog:` lines; `public/privacy.html` (problems, day status, share
target, the Garmin file); README, glossary, tour, `about.html`; the welcome slides and README screenshots regenerated
(recipe in HANDOVER); `docs/qa-checklist.md` sections per stage; HANDOVER's working agreement updated (taste calls →
decide, advanced users → settings file); this plan's progress log.

---

## 5. Order and dependencies

```
0 groundwork ─┬─> 1 numbers ─> 2 words/UI ─> 3 plan/nav ─> 4 Home ─> 5 logging ─> 6 live
              └───────────────────────────────────────────────> 7 data 3.41 ─> 8 features ─> 9 Coach
                                                                              10 settings (after 4 and 8)
                                                                              11 wide (after 4)   12 docs (each stage)
```
Stages 1-6 need no data bump and can ship one by one. Stage 7 ships as one release (every device updates before
sync). 3.4 and 5.4 first write the completion date; stage 7 turns it into `day`.

## 6. Risks

- **Stage 7 is large**: a failed step restores the pre-migration copy (existing mechanism); each sub-step is tested
  alone, and the private backup test runs the whole chain. Sync refuses to merge with an older device until it
  updates (existing `SyncVersionError`).
- **Home hub changes habits**: the old card content stays one tap away in the row sheets.
- **Removed settings**: stored values are dropped by the preference migration; the settings file keeps the advanced
  ones reachable.
- **Android-only parts** (share target, calendar write after the place/id change, notifications) cannot be verified
  here.

## 7. How each stage is verified

Unit tests first (pure logic in `lib/`), `npm test`, `npm run check`, `npm run build`; the private backup test
(`realBackup.private.test.ts`, git-ignored) extended per stage; headless scripts in `scripts/headless/` at phone,
tablet and laptop sizes, light and dark; QA checklist rows for the phone. Nothing is reported as working on a phone
until Nathan has tried it.

## 8. Not in this plan

Google Calendar API sync (shelved before), Health Connect changes, a token-exchange proxy for Strava, anything about
signing or `versionCode`.

## 9. Coverage matrix (every finding of the review → item)

| Finding | Item(s) |
|---|---|
| #1 three load numbers | 0.3, 1.1, 1.2 |
| #2 five adherence figures | 0.3, 1.3 |
| #3 fingers contradiction | 7.5, 8.2 |
| #4 Home collapsed headers | 4.1-4.6 |
| #5 "Quick log" twice | 2.1 |
| #6 week numbering, year bug, grid badge | 1.4, 2.11 |
| #7 readiness stale inputs, headline | 1.5 |
| #8 phase from stored blockId | 1.8, 7.3 |
| #9 seven logging paths | 5.1, 5.2 |
| #10 five ratings, default 5s, "on the clock" | 2.9, 5.3 |
| #11 settings sprawl | 10.1-10.5 |
| #12 pain "Gone" looks selected | 2.10 |
| §2.1 cards compute their own numbers | 0.3 |
| §2.2 data-model shortcuts | 7.1-7.11 |
| §2.3 three taxonomies | 7.5, 8.1 |
| §2.4 "both behind a setting" | 10.1, D1 |
| §2.5 AI text length | 2.20, 2.21, 9.5 (D19) |
| §2.6 formatting | 0.1 |
| §3 never-done sessions | 3.5 |
| §3 Free Bouldering catch-all | 7.5, 8.2 |
| §3 legacy load scale not signalled | 1.9 |
| §3 settings you changed (defaults reverted, model knob moves readiness) | 10.1, 1.5 |
| §3 prompt size | 9.3 |
| §3 places by name | 7.6, 8.3 |
| §3 no day status | 7.8, 8.4 |
| §3 back-filled dates | 3.4, 5.4, 7.2 |
| §3 Garmin archive size | 7.12 |
| §3 Garmin activities stale | 2.13 |
| A1 load | 1.1, 1.2 |
| A2 durations | 0.1, 1.7 |
| A3 adherence | 1.3 |
| A4 week labels | 0.1, 1.4 |
| A5 readiness | 1.5 |
| A6 wellness ranges | 1.6 |
| A7 fingers | 7.5, 8.2 |
| A8 Plan vs History for done sessions | 1.7 |
| B1 Quick log | 2.1 |
| B2 "Log a workout" | 2.2 |
| B3 phase/block | 2.3 |
| B4 spelling | 0.5 |
| B5 load unit | 1.1 |
| B6 planned value labels | 2.4 |
| B7 area names | 2.5 |
| B8 "ACWR" | 1.5 |
| B9 "not saved yet" | 2.6 |
| B10 notes fields | 2.7, 7.1 |
| B11 test verbs | 2.8 |
| B12 rating title/verbs | 2.9 |
| C1 Home feed | 4.1-4.6 |
| C2 + entry points, rail hamburger | 3.2, 11.4 |
| C3 AI entry points | 9.1, 9.2 |
| C4 Plan top bar | 3.1 |
| C5 Settings root reads as sub-page | 2.22 |
| C6 Goals card | 3.3 |
| C7 Escape leaves the tab | 0.2 |
| D1 viewer footer, value styles, long notes | 2.20 |
| D2 live session (Starts, Next card, changeovers) | 6.1-6.3 |
| D3 board/problem logging | 7.7, 8.6 |
| D4 rating details | 2.9, 5.3 |
| D5 three "I did it" models | 5.1, 5.2 |
| D6 week note | 2.21 |
| D7 done session in two places | 3.4, 7.2 |
| E1 findings hide icons | 2.16 |
| E2 best sessions copy | 2.17 |
| E3 heatmap range, legend | 2.18 |
| E4 pain timeline names, illness as a lane | 2.19, 7.8 |
| E5 tests vs exercises | 7.9, 8.5 |
| E6 axis dates | 0.1 |
| F1 notes = name | 7.1 |
| F2 date semantics | 5.4, 7.2 |
| F3 blockId | 1.8, 7.3 |
| F4 test sentinel | 7.4 |
| F5 places by name | 7.6 |
| F6 phase colour as class string | 3.6, 7.10 |
| F7 three taxonomies | 7.5, 8.1 |
| F8 stored plannedLoad/notes per slot | 7.11 |
| F9 device-local keys not backed up | 7.13 |
| F10 Garmin archive synced | 7.12 |
| F11 legacy names | 5.5 |
| G1 pain buttons | 2.10 |
| G2 year grid | 2.11 |
| G3 colour overload | 3.6 |
| G4 truncation | 1.4, 2.23 |
| G5 weather offline | 2.12, 8.3 |
| G6 metrics card, duplicate alerts | 2.13 |
| G7 habits pitch | 2.14 |
| G8 tablet/laptop | 11.1-11.3 |
| G9 welcome slides | 4.7, 12 |
| G10 date formats | 0.1 |
| G11 alerts count / a11y | 2.15 |
| H1 tunables count, double reset | 10.2, 10.5, 4.6 |
| H2 taste toggles | 10.1 |
| H3 tunables move numbers silently | 1.5, 10.2 |
| H4 library tabs vs analytics categories | 8.1 |
| I1 dialog layer by class names | 0.2 |
| I2 hidden registries | 0.4 |
| I3 god components | 6.4 (and `state.svelte.ts` split along stage 7's store changes) |
| I4 formatting re-implemented | 0.1 |

## 10. Progress log

- 2027-01-02: review done, survey answered, plan written. Nothing built yet.
- 2027-01-02: **Stage 0 built** (branch `ccr-970a6c28-9ukft6`, not on `main`), six commits: formatting (0.1),
  British spelling (0.5), Dialog and the layer stack (0.2), the metrics layer (0.3), and 0.4 in two (done-by-import;
  session settings and learned durations). Checked: `npm test` (3007 passed, 3 expected failures, 3 todos; the two
  unhandled errors are the old ones: the offline icon fetch the sandbox blocks, localforage in compactDetails),
  svelte-check clean, `npm run build`. Headless: `escape-e2e` 11/11 (the old code fails two of its checks, C7),
  `session-rows` 32/32, `breaks` 38/38, `logged` 19/19, `phases` 26/26, `habits` 68/68, `phase-timeline-touch` 6/6,
  `autostart` 18/18 (two of its checks failed earlier on both the old and the new code and passed on the last run:
  timing, not this work). **Not done**: the real backup through `realBackup.private.test.ts` (the upload was gone
  from the container before it could be read; needs a re-upload), anything on a phone, the Android back button and
  a hardware Escape key on the device.

  What each item came to, and where it differs from the table above:
  - 0.1: `lib/format` has `formatDay`, `formatDayRange`, `formatMonth`, `formatWeekday`, `formatDateTime`,
    `formatAgo`, `formatMinutes`, `formatWeek`, `formatWeekRange`, `formatWeekLabel`, `formatWeekWithDates`;
    `noHandFormatting.test.ts` fails on `toLocale*String`/`Intl.DateTimeFormat`, forced `en-GB`/`en-US` and a
    hand-built `" min"` outside it. Two files keep `" min"` on an allowlist: the quick-log language (it is what the
    parser reads) and the timer presets (fractions of a minute).
  - 0.2: `Dialog.svelte` over `lib/ui/layerStack.svelte.ts`; `Sheet` is built on it (its `level` prop is gone). Not
    7 but 20 hand-made `fixed inset-0 z-[…]` overlays moved onto it. A guard test keeps new ones out (the tour's
    spotlight is the one allowed).
  - 0.3: `lib/metrics` (`sessionFacts`, `weekFacts`, `sessionOutcome`, `doneShare`), all inputs through
    `MetricsContext`. The consistency test asserts what already agrees (Recap, day strip, Phase card planned load,
    Analytics strip and outcomes, AI history) and marks the three known disagreements as expected failures named
    after the stage 1 items that fix them (1.1 Phase card load, 1.2 % of plan, 1.3 done share with skipped). The
    Plan list, History and the viewer compute in the component, so they are todos until stage 1 gives them a lib
    function - the table promised them now.
  - 0.4: `doneByImport`, `learned` and `SessionSettings` are arguments (required, so a caller cannot forget them);
    the four registries and their App effects are gone, and `noHiddenInputs.test.ts` keeps them out.

  Judgment calls (overrule any):
  1. The overlays moved onto `Dialog` keep their own look (full-screen session, centred editor, the drawer); only
     their stacking, back handling, Escape and dialog semantics are shared. Making them all look like `Sheet` is a
     design change, not groundwork.
  2. Stacking is by open order: what opened last is on top (z = 100 + 2 per layer, capped at 158). Two layers are
     pinned above everything: Welcome (180) and the import busy screen (200). The floating timer and circuit pill sit
     just above the live session, below anything opened over it.
  3. Escape goes through the back stack: it closes only the top layer, and only when that layer can be closed; an
     open menu takes it first.
  4. Minutes are written "45m", "1h 52m", "2h" everywhere (the Home format), not "45 min".
  5. AI prompt text keeps fixed English dates and US spelling ("Analyze Past" is the mode's name there): it is read
     by a model, not by the athlete, and the prompt tests pin it. `lib/ai` is outside both guard tests.
  6. `weekFacts.planShare` credits a session done by an imported activity with its planned minutes, so a run that
     replaced a planned run counts toward "% of plan" (the same rule as done/missed).
  7. `hapticsConfig` is still set by an App effect the same way; it is not one of the four in 0.4 and was left.
- 2027-01-02: **Stage 1 built** (same branch, not on `main`), nine commits, one per item. Checked: `npm test` (329
  files, 3036 passed, 21 skipped; no expected failures or todos left; the same two unhandled sandbox errors as in
  stage 0), svelte-check clean, `npm run build`. The real backup (re-uploaded) through `realBackup.private.test.ts`,
  numbers per week printed and compared by hand (the figures stay out of the repo: private data): the Phase card's
  load now equals This week's (it used the logged-values estimate); % of the plan moved to minutes (a week the old
  way read well over 100% now reads under it); Progress and the finding give the same adherence (they did not);
  Body Battery's usual range stays inside 0-100 (it went past 100); every done session gets its phase from the day
  (about a third had no stored `blockId`; none of the stored ones disagreed). Headless at 400x860, light and dark, example data and the real backup: Home, Plan,
  History, Analytics (all four tabs) show no NaN / undefined / "pts" for load and no page errors; This week, the Plan
  list and the Phase card give the same load and done count on both; the PDF export's week picker opens, lists the
  weeks with dates and phase week, and picking one closes it. **Not done**: anything on a phone; the AI Coach week
  picker was only checked by svelte-check and the PDF one.

  What each item came to, and where it differs from the table above:
  - 1.1: `shownLoad` (rating when logged, planned load otherwise) for Plan rows and the viewer; the Phase card's bars
    and readout, the Plan section total and the week recap read `weekFacts`. `ratingScale` is gone: the "rest of the
    week" finding and the taper (which also used it) take planned load as it is. "pts" is gone for load (sleep score
    keeps "pts": a score out of 100).
  - 1.2: `planShare` in `lib/metrics` (minutes done / planned, over every session of the week) replaced
    `planProgress` and `calculateWeeklyAdherence` everywhere: This week, the Phase card, the recap, Analytics' plan
    line, the week sheet, the widget, "since your last plan", the session review ("% of the planned time"), the PDF.
  - 1.3: `adherenceOf` / `recentAdherence` (`ADHERENCE_WEEKS = 4`): Progress reads "Last 4 weeks: X of Y planned
    sessions done (n skipped)"; the streak is its own line, "N weeks in a row with a session" (`weekStreak`); the
    finding says "X of Y (n skipped)."; Done vs Missed says "in this window" and counts skipped as not done; the AI's
    missed-sessions list carries skipped ones, marked "(skipped)".
  - 1.4: `trainingState.weekLabel` / `phaseWeek` (`lib/planning/phaseWeek`): dates and the phase week on This week,
    the recap, the Phase card, the week sheet, the share image; the ISO week only small in Plan (`formatIsoWeek`,
    "2026 · week 53" in the calendar's header). `WeekPicker.svelte` (a field plus a sheet of weeks) replaces the
    native selects in the AI Coach and the PDF export. Findings and the block review name weeks by their dates.
  - 1.5: `lastSeenReadings` gives the day of the last sleep/HRV reading ("no sleep or HRV since Mon"; "no ... yet"
    when there never was one); advice clauses ordered by what they cost, with a new one for moderate fatigue (from 10
    points); "load ratio" for "load (ACWR)"; "custom model" link on the Readiness card when a readiness, load-ratio or
    fatigue tunable differs from its default (`changedReadinessModel`).
  - 1.6: `usualRange` in `recoverySeries`: p10-p90 clamped to 0-100 for Body Battery high/low, sleep score and stress;
    the Wellness panel and the Recovery trend lanes use it.
  - 1.7: `SessionFacts.startTime` (`startTimeOf`: the first recorded stretch of a live session, otherwise the stored
    time) and `shownMinutes`; Plan rows, the calendar blocks and the phone calendar events use them.
  - 1.8: `SessionFacts.blockId` / `phaseId` from the day; History's label and filter, the block review (sessions by
    the day they happened, counted by the one D4 rule) and the AI history read it. `blockId` is no longer read.
  - 1.9: `isLegacyLoad` / `showsLegacyLoad` / `LEGACY_LOAD_NOTE` in `lib/metrics`; Rolling load, the Phase card's
    bars and the block review's load per week say "Sessions before 2 Jan 2027 use the old load formula." when one such
    load is in view; the load info says the same. No conversion.

  Judgment calls (overrule any):
  1. The taper lost `ratingScale` too (1.1 only named the finding): its planned load is on the rated scale already.
  2. Home's header and the Phase card keep "Week 1 of 4" (the phase week is what they are about); the dates are in
     the readout line.
  3. Analytics' load and mix charts keep short "W49" labels on the axis, in the tapped readout and in the chart
     table: dates do not fit under 13 columns on a phone. Dates in the readout and table would be a small stage 2
     change (say if you want it).
  4. The AI keeps ISO week names in prompts (`blockReviewLines` default, "since your last plan"): a model reads them.
     Its weekly history does not get a % of plan line (1.2 named it; nothing there showed one before, so nothing
     disagreed).
  5. The real start comes only from recorded stretches; a session logged afterwards keeps the time typed or planned.
  6. The PDF's done rows show only the rated load, no planned load beside it.
  7. The block review counts a session in the phase of the day it was done, so a session planned in the last week
     but done after the phase ended belongs to the next phase.
  8. The moderate-fatigue clause starts at 10 points of fatigue cost (`MODERATE_FATIGUE_COST`).
  9. "Custom model" ignores `readiness.bodyBatteryLow` (a display threshold, not part of the score).
  10. The p10-p90 range applies to the sleep score in the Recovery lanes as well as on Wellness.
  11. The calendar draws a done live session at its real start; the phone calendar write follows the same start.
  12. The old-formula note shows whenever an old load is in view, also on a chart wholly before 2 Jan 2027 (its done
      bars sit next to planned load worked out the new way), not only on charts that span the date.

  Seen on the way, not changed (stage 2 material): on example data the alert "Load spiked 12% week-over-week" sits
  above a recap that says "Down 72% vs the week before" (the alert is the load ratio's ramp for an earlier week and
  does not say which); the recap can print "−0 on the week before" for weight; the real backup's doubled past week
  (the one Nathan chose to keep, 2026-11-30) reads as mostly missed in the recap.
- 2027-01-02: **Stage 2 built** (same branch, not on `main`, not pushed), one commit per item (2.1-2.23) plus four
  from Nathan's answers and the notes seen in stage 1 (week recap, spike alert, Analytics week dates, a test pinning
  the old-load note) and one for the scripts. Checked: `npm test` (336 files, 3074 passed, 21 skipped; the same two
  unhandled sandbox errors, plus localforage in the private test), svelte-check clean, `npm run build`. The real
  backup through `realBackup.private.test.ts`, with a stage 2 block that asserts without printing (no "−0" in twelve
  weeks of recaps, spike alerts name their week, every week note reads as blocks, no "undefined"/"NaN" in the value
  lines). Headless at 360 and 400 px, light and dark, example data: Home, Plan, Log, History, Analytics and Settings
  show no NaN/undefined, no sideways overflow, none of the retired words and no page errors; each item looked at on
  its screen (year grid, weather offline, metrics from Garmin, Alerts and Needs a look, findings menu, heatmap,
  session viewer, week note, Settings root, AI Coach tabs, the tapped readout). Accessibility snapshots: Alerts
  (the Housekeeping row is one button, no "Note:") and the pain check-in (a group "How is it today?" with four
  buttons and their pressed state). e2e: `session-rows` 32/32, `breaks` 38/38, `logged` 19/19, `phases` 26/26,
  `escape` 11/11, `autostart` 18/18, `habits` 69/69 (it failed four checks once while the test suite ran beside it,
  then passed alone), `phase-timeline-touch` 6/6 after its script followed the "Phases" rename. **Not done**:
  anything on a phone (long-press peeks and holds were only tried with emulated touch), Health Connect's Import, a
  real offline state (the offline views were driven through the stores).

  Nathan's answers, folded in:
  - Analytics week labels: the axis keeps "W49"; the tapped readout and the chart tables name the week by its dates
    (a month column by its name and year) - `columnName` in `lib/analytics/range`.
  - The old-load-formula note stays whenever an old-formula load is in view, also on charts wholly before
    2 Jan 2027 (it already did; now a test says so).
  - The load-spike alert says which week it means ("Last week (dates): load spiked 12% on the week before ...";
    "week-over-week" is gone from the text); the week recap says "the same as the week before" where it printed "−0".

  Judgment calls (overrule any):
  1. 2.3: the reusable kind (Strength, Deload) is a "phase type" / "kind of phase" where the two must be told apart; a
     dated run is "a phase". Old migrations keep "Training Block" (a default name written into old data).
  2. 2.4: cadence is minutes per problem everywhere the app uses it (timer, AI contract); the editor said "boulders or
     routes / min". The label now says "Pace (minutes per problem)" and the viewer "a problem every 4m". No data
     changed. "Difficulty/RPE" → "RPE".
  3. 2.4: a hold's count and time read as one ("2 × 20 s": reps, or sets when there are no reps); with both sets and
     reps, "3 sets · 2 × 20 s". Per-set lists stay as they are.
  4. 2.5: History's letter for the whole-body rating is W (was S for systemic); the CSV export's column is "Whole Body
     Fatigue". The rating sheet shows each area's colour as a dot (the letters stay where ratings are listed). The
     stored key stays `systemic`.
  5. 2.6: besides the words, the other marks of "not saved yet" went too (the dashed dot in Plan's day strip, the
     cloud icon in the viewer and on the Log screen, the quieter look of such rows in Plan, Home's Today and the Log
     screen). The calendar's softer fill for them stays: that is part of the calendar's look, a stage 3 question.
  6. 2.9: where the clock did not run, the training time says where its first number came from instead: "45m saved"
     (the session had a time, e.g. a live session older than the recorded stretches) or "1h 30m estimated" (from its
     exercises), with "was …" / "estimate was … — reset".
  7. 2.11: the year grid is split by year, each with its label above its cells; a cell's year is its ISO week-year
     (week 53 of 2026 sat under 2027: the year came from a date in the week, not the week). The number shows on the
     picked week, this week, on hover and while a finger holds a cell (the tooltip shows too, with the dates; a hold
     does not select). The legend wraps (three rows at 400 px on the example data) instead of scrolling sideways.
  8. Plan's week card: this week's dates go on their own line under "This week" (inline, they wrapped and left a "·"
     leading the line at 400 px).
  9. 2.12: when the home weather and every crag are offline, the Weather card is the one line and the Crags card stays
     away; with only the crags offline (or the Weather card hidden), the Crags card is a line "Crag weather offline ·
     Retry". A crag row that is offline while others load says "offline", with one Retry under the list.
  10. 2.13: a metric "has a source" when its newest reading came from an import (typing one by hand makes it yours
     again). Its row keeps a small pencil beside Import, so a value can still be typed. Import runs Health Connect
     where it is switched on; otherwise it opens the page that imports (Import activities for a Garmin export, the
     Health Connect page). The grouped alert gives the freshest of the source's quiet metrics ("Garmin data is 6 days
     old") and opens the import for Garmin.
  11. 2.15: housekeeping = a backup to make, data gone quiet (per metric or per source) and Garmin imports to refresh;
     "rate this session" stays on Home (it is about training). Home shows them as one row ("Housekeeping: <the one
     alert>" or "N things · in Settings") that opens Settings → Sync & backup, which lists them under "Needs a look"
     with their actions. The Alerts count is the rows shown. An alert that opens the import page now has its chevron
     and is tappable (it was not).
  12. 2.16: a finding is hidden from a long-press (or right-click) menu that also offers to open its chart; a finding
     that opens nothing gets a "…" (its one icon). A line under the list says "Hold a finding to hide it." so the
     gesture can be found.
  13. 2.17: the card's sentence gives the gap between the better and the worse third ("about 6% better after … than
     after …"), not each third against your usual, and drops the typical values; the AI's version (`describeFinding`)
     keeps the numbers, with "0 %" instead of "−0 %".
  14. 2.18: the shades always compare a day with your training days over the past year (quarters), whatever the range,
     so "hard" means the same at 4 weeks and at a year; the legend names the five shades (rest, light, moderate, hard,
     very hard) instead of giving load numbers. At 1Y the cells are small again on a phone (the reason the card had
     defaulted to 6 months); month labels thin out to every other month there.
  15. 2.19: `PainIssue.shortName` is an optional field with no data bump (nothing validates issue fields; an older app
     on another device keeps it unless it edits that issue). It is used only for the Pain timeline's row names (up to
     16 characters); the full name stays in the readout, the tooltip and for screen readers. The name column grew from
     80 to 96 px; names still wrap to at most two lines.
  16. 2.20: the "?" next to Log as text is always there (not tied to the Help buttons preference, as "setting-free"
     asks) and toggles the same line the first open shows. Every exercise reads as one line (no more grid for
     long/many values); the line truncates and the chevron opens the labelled grid under it. Folded notes leave blank
     lines out so three lines hold words; "more" only when the text is really cut (measured). Live-session notes are
     not clamped (the viewer only). Re-rate became an icon button so "Whole body" fits at 360 px (folded into 2.5).
  17. 2.21: the read mode reads a small, safe subset - blank-line paragraphs, "- / * / •" bullets, "1." items, "#"
     headings, **bold** - as plain Svelte text (no HTML). It applies to every note that uses the shared sheet (week,
     phase and goal notes). "Clear note" in the "…" menu is a sheet whose row says the text cannot be brought back, so
     there is no second "are you sure?". Cancel while editing goes back to reading (asking first if there is typing to
     lose); Save still closes the sheet. An empty note opens straight into the editor, without raising the keyboard.
  18. 2.22: with the drawer or rail Settings was already the highlighted row; the one change is that, with the bottom
     bar (no Settings tab), the Settings root no longer has an arrow back Home. Its title sits where the tabs' titles
     sit; the bar's tabs lead away and phone Back still goes Home. No tab is lit while on Settings with the bottom bar
     (there is none to light).
  19. 2.23: AI Coach tabs are one short word each - Plan · Analyse · Context · Tidy · Food - sized to their words (no
     truncating); the title under "AI Coach" keeps the full name ("Change your plan", "Tidy your data") and each tab
     has it as a tooltip. Fits at 320 px too.
- 2027-01-02: **Stage 3 built** (same branch, not on `main`, not pushed), one commit per item (3.1-3.6) plus one for the
  docs. Checked: `npm test` (341 files, 3121 passed, 21 skipped; the same unhandled sandbox errors as before), svelte-check clean, `npm run build`.
  The real backup through `realBackup.private.test.ts`, with a stage 3 block that asserts without printing: every done
  session is in exactly one week, the one it was done in, and no load is lost; moved sessions are found; the never-done
  rule is counted and checked again the plain way; every phase gets a colour of its own. Headless at 360 and 400 px,
  light and dark, example data, Plan in both the Weeks and Calendar views (week as a list and as an hour grid, and the
  day), plus Home, Phases and the phase settings (and High contrast for the colours). e2e: `plan-nav` 76/76, `session-rows` 32/32, `breaks` 38/38, `logged` 19/19, `phases`
  26/26 (one run failed while a source file was being edited under the dev server; two runs alone passed), `escape` 11/11,
  `autostart` 18/18, `habits` 69/69, `phase-timeline-touch` 6/6. `plan-nav-e2e` is new
  and holds the touch checks of the + menu (hold, slide, lift and tap). **Not done**: anything on a phone - the hold
  menu was only tried with emulated touch, so its feel, its haptic and the finger covering the rows are untested; the
  new phase colours were only seen in screenshots.

  Nathan's answers, folded in:
  - 3.1: the switch and Phases share one row; the title row keeps only AI and the gear.
  - 3.2: a small menu above the +; the finger can slide to a row, or lift and tap one.
  - 3.3: a gold bar with the name across the goal's days under the week card's day strip, and a small gold mark on that
    week in the week grid; a tap opens the goal on the Phases page. It replaces the trip line.
  - 3.4: one faint line on the planned day, no load or time, a tap goes to the real one; in the calendar a faint outline
    at the planned time. A session done in another week counts in **the week it was done** (not what was recommended): the
    planned week shows one fewer, and past numbers change on every screen.
  - 3.5: Drop, Move and Keep as it is only; **"Make optional" is left out** and comes with stage 7's data change. The note
    is one line above the sessions in the Weeks card, one session at a time, only while it is still coming up; Keep is
    quiet until four more misses.
  - 3.6: palette B: teal, fuchsia, brown, violet, sky, pink, slate, indigo.

  Judgment calls (overrule any):
  1. 3.1: the Weeks | Calendar switch is hidden while Plan B is being edited.
  2. 3.2: on Plan the + adds to the day picked in the strip (today, or Monday in another week); "Add to the plan" from
     any other screen means today. "Log a session" is left out of the menu while a session runs, and the menu is off in
     Plan B mode. Plan keeps its + while a session runs. Text buttons in empty states stay (they are not a +).
  3. 3.2: with the rail's hamburger gone, the sync dot sits on the rail's Settings, and the tour restarts from Settings
     → About & Help.
  4. 3.3: the Phases page opens over any screen and Back returns there. A tap on a goal opens its edit form. A one-day
     goal's bar shows only its icon. The timeline marks goals too, and "N sessions planned during it" moved there. The
     setting for the Goals card under the calendar is gone with the card, and the tour's Goals step joined the Phases one.
  5. 3.4: a live session that ran past midnight is on the evening it began; a date changed by hand wins. Changing the
     date of a done session in the editor also moves its plan, as before, so that leaves no "moved" line.
  6. 3.4: done sessions are no longer dragged in Arrange (their day is a fact; change the date in the editor). Copying a
     week copies its plan, wherever its sessions were done. Clearing a week clears what it shows, so a session done there
     but planned for another week goes too and does not come back in its own week.
  7. 3.4: Month and Year show no "moved" outline (no room for it to mean anything). The AI reads the day and week done.
  8. 3.5: sessions are the same one by name, ignoring case, across phases; only unnamed ones go by template. A skipped one
     counts as not done (D4); one done by an imported activity, or marked as done within another session, ends the run.
  9. 3.5: Drop and Move reach the usual week of every phase running now or later, and sessions saved ahead. A move to a
     day already over this week leaves this week's session where it is. Keep is remembered on the device only.
  10. 3.5: the AI gets the pattern once ("Campus: not done the last 6 times it was planned (Mon, Thu)") in place of its
      single misses, and is asked to drop, move or shorten it. Looking back at past weeks, it is the pattern as it was then.
  11. 3.6: the thirteen old colours become eight. Where two phases would fall on the same one (green and lime), the
      class that always means it keeps it and the other takes a free colour. Picking a colour still stores an old class,
      so an app from before this draws something sensible until stage 7 stores the keys.
  12. 3.6: the same eight hexes in light and dark, as shown in the question; indigo and teal are quiet on the dark ground
      (indigo is under 3:1). High contrast lifts teal, violet and indigo. A new phase gets the first colour not in use.
- 2027-01-02: **Stage 4 built** (same branch, not on `main`), one commit per item (4.1-4.7) plus one for the new e2e
  script and one for the docs. Checked: `npm test` (342 files, 3141 passed, 21 skipped), svelte-check clean, `npm run build`. The real backup through
  `realBackup.private.test.ts`, with a stage 4 block that asserts without printing: the stored Home layout carries over
  whole and once, the recap row says what the week's facts say, every open pain issue has a chip, Needs a look never
  shows more than three and loses no warning. Headless, Home at 360 and 400 px, light and dark:
  example data, the real backup with the default layout and with the stored settings from the file, and a new user; no
  page errors and no sideways scrolling.
  e2e, one at a time: `session-rows` 32/32, `breaks` 38/38, `logged` 19/19, `phases` 26/26, `escape` all ok, `autostart` 18/18, `plan-nav`
  76/76, `habits` 71/71, `phase-timeline-touch` 6/6, `home` 61/61 (light 400 and dark 360).
  `home-e2e` is new. **Not done**: anything on a phone; the weather row and its sheet with a real forecast (the network
  is blocked here: seen offline and without a place only); dragging a row in Settings → Home by finger (the order was set
  through the store).

  Nathan's answers, folded in:
  - 4.1: readiness is a line under the session in the Today card (dot, word and number, the main reason); a tap opens it.
  - 4.1/4.2: sleep, HRV, resting heart rate and the fatigue bars live in the readiness sheet; bodyweight is in Check in.
  - 4.2: habits are one chip that opens a sheet.
  - 4.3: the training mix, the weekly targets and the missed sessions are in a sheet behind the This week title.
  - 4.4: the weekly check-in is a row in Needs a look ("Review the week and plan the next", "Not this week") and counts
    towards the three.
  - 4.6: cards are fixed, Check in and This week can be switched off; rows can be ordered and switched off. Dropped: the
    54 switches inside the cards, folded cards, the fatigue radar (bars stay), Simple Home (always on now) and the two
    list lengths (Recent shows 10, Progress up to 10 tests). Only the 0-10 conditions score has no successor.

  Judgment calls (overrule any):
  1. 4.1: the line adds which reading is missing and since when; readings never logged are only named in the sheet. It
     stays away until anything is logged. Days under 180 days old are shown without the year.
  2. 4.1: a session in the Today card shows its start, length, place and exercises, no exercise count or load. There is
     no Log button beside Start: on a rest day there is one, otherwise hold the session or open it (stage 5 brings the
     Log sheet).
  3. 4.2: the four answers drop over the strip and close on a tap outside, Escape or Back; "Not today" is gone. An
     issue answered today is ticked and a tap opens it. Chips use an issue's short name. The weight chip appears once
     anything is logged. The pain prompt setting still decides whether pain chips show.
  4. 4.3: missed sessions moved from Today to the This week sheet, and so did the warning for going over a target. "Load
     ratio needs 4 weeks" is left out when nothing is planned.
  5. 4.4: the order is warnings, the weekly review, notes, housekeeping; "N more" opens all of them. Nothing for a new
     user.
  6. 4.5: Weather & crags is one row; Timers is a row of its own, only with saved timers. Recap, Progress and Recent
     activity wait for the first entry. Recent activity leads with the day, as a long name is cut off. Phase and goal
     notes are in their sheets, and the Phase sheet links to all phases.
  7. 4.6: Get started leads the page and can only be closed, not switched off. Today, readiness and Needs a look can no
     longer be hidden.
  8. 4.6: an older order is kept for the rows; one nobody had changed takes the new default. Weather and Crags were two
     cards: the row is hidden only when both were. Check in is hidden only when Metrics, Habits and the pain question were
     all off. Another device on an older app that syncs its layout back can turn Check in on again.
  9. 4.7: the example data has an open pain issue and two habits now, so Check in has something to show in the tour and
     on the welcome slides. The tour has two more Home stops (Check in, the rows). All three slides and the share image
     were rendered again, so they show stage 3's Plan too.
