# Boulder Tracker

**Plan, log and understand your climbing training.** Free, open source, no account: your data stays on your device.

![Boulder Tracker: the plan, Home and analytics screens](public/img/og.jpg)

Boulder Tracker is a training planner and log for bouldering and climbing, built with Svelte 5 and Vite. It runs in the browser, installs as a web app on iPhone and Android, and as a native Android app.

<p align="center">
  <img src="public/img/intro-home.webp" alt="Home" width="31%">
  <img src="public/img/intro-plan.webp" alt="Plan" width="31%">
  <img src="public/img/intro-analytics.webp" alt="Analytics" width="31%">
</p>

## Install

Everything is at **https://bouldertracker.nathanzumbusch.de/**.

### Android app

It adds Google Drive sync, home-screen widgets, reminders, launcher shortcuts, Health Connect, your phone's calendar beside the plan, your sessions written into a calendar of your own, and timer sound with the screen off. It is not in the Play Store, so you install the APK yourself:

1. Download [boulder-tracker.apk](https://bouldertracker.nathanzumbusch.de/android/stable/boulder-tracker.apk) on your phone and open it.
2. If Android asks, allow your browser to **install unknown apps**, then go back and tap Install.
3. Play Protect may say it hasn't seen the app before, because it isn't from the Play Store. Tap **More details → Install anyway**.
4. Updates arrive inside the app (Settings → About & Help → App updates). Each one is checked against its SHA-256 before Android installs it, and a backup is saved first.

Needs Android 8 (API 26) or newer.

### iPhone and iPad

Open the site in **Safari**, tap Share → **Add to Home Screen**. (Links opened inside Reddit, Instagram and other apps can't install: open them in Safari first.) The Home Screen app keeps its own data, so set it up there rather than in the browser tab.

### Any browser

Just [open the web app](https://bouldertracker.nathanzumbusch.de/). It works offline once loaded.

### What works where

| | Android app | iPhone Home Screen | Browser |
| --- | --- | --- | --- |
| Works offline | Yes | Yes | Once loaded |
| Google Drive sync | Yes | No | No |
| Reminders | Yes | No | No |
| Timer sound, screen locked | Yes | No (keep the screen on) | No (keep the screen on) |
| Widgets, shortcuts | Yes | No | No |
| Health Connect import | Yes | No | No |
| Phone calendar on the Plan | Yes | No | No |
| Sessions written into your calendar | Yes | No | No |
| Backups | Automatic, weekly | By hand | By hand |

A browser (Safari especially) can erase a website's data after a while. Installing to the Home Screen and saving a backup file now and then (Settings → Data & connections → Sync & backup) keeps your training safe.

## Is the APK safe? Check it yourself

The APK is built by GitHub's servers from this repository on every release (`.github/workflows/deploy.yml`), and each build records the commit it came from. On the [site](https://bouldertracker.nathanzumbusch.de/about.html#verify) you'll find the commit, SHA-256 and signing certificate of the current build. To check on a computer:

```bash
sha256sum boulder-tracker.apk                      # must match the SHA-256 on the site
apksigner verify --print-certs boulder-tracker.apk # who signed it
gh attestation verify boulder-tracker.apk --repo NZumbusch/boulder-tracker
```

The last command asks GitHub to confirm this exact file was produced by this repository's workflow. (Builds from before attestations were added don't have one.) The signing key is the developer's own, so Android treats an update signed with any other key as a different app: see [docs/signing.md](docs/signing.md).

## Feedback

Found a bug, or want something? Open an [issue](https://github.com/NZumbusch/boulder-tracker/issues/new), or use Settings → About & Help → *Report a bug or send feedback* in the app, which prefills your version and device. Training aids here (readiness, load, pain tracking, AI prompts) are not medical advice.

## What it does

- **Plan**: phases with a typical week each, and per-week edits on top. Two views of the same plan, switched at the top and each opening on the day you were on: **Weeks** (the year as tiles coloured by phase, the selected week's sessions below) and a **Calendar** (day, week, month, year, with trips and competitions, your phone's events beside the sessions, drag to reschedule, and a *Focus on sessions* mode that greys the phone's events). The **Phases** page is a timeline of every phase: drag its ends, split, move, repeat a cycle such as three weeks plus a deload, and see days that have no phase. Goals (competitions and outdoor trips, with projects) live on the Phases page and show as gold bars in both views.
- **Train**: a live session with a timer, interval and set runs, logging each exercise against its target. Any session opens in one full-screen view: start it, edit it in place, or log it as planned.
- **Home**: today's sessions with readiness in a line (fatigue, load ratio, sleep, HRV), a check-in for pain, bodyweight and habits, the week so far, and what needs a look. Last week, the phase, the next goal, progress, recent sessions and the weather at home and your crags are a line each that opens in a sheet; those can be reordered or switched off.
- **History and sends**: completed sessions and outdoor sends (8a.nu CSV import) with shared filters, and a grade chart.
- **Analytics**: rolling load with the acute:chronic ratio, training mix, fatigue, adherence, recovery warnings, outdoor grades, bodyweight and benchmarks.
- **AI coach**: builds a prompt with your plan and history to paste into any AI chat (ChatGPT, Claude, Gemini…), then imports its reply as a reviewable list of changes. The same flow fills or logs a single session.
- **First run**: a short welcome (training level, units, home location; on iPhone Safari the install steps first), then an optional tour of every screen on example data (`src/lib/tour/`, steps in `steps.ts`). Replay from Settings → About & Help.
- **Data**: JSON backup and restore, CSV / PDF / calendar export, and on Android local notifications (post-session rating, daily metrics).

## Development

```bash
npm install
npm run dev      # dev server
npm test         # vitest
npm run check    # svelte-check (types)
npm run build    # production build into dist/
npm run icons    # regenerate the offline icon bundle after using a new icon
```

Icons are bundled rather than fetched from the Iconify API, so the app works offline. A test fails if an icon is used but not bundled; `npm run icons` fixes it.

**What's new** (Settings → About) is written from git when the app is built: each commit is a header (its subject up to the first colon or " - ") that opens to its detail. To word the detail for the people using the app, add a `Changelog:` line to the commit message (it may continue on indented lines), or `Changelog: -` to keep a commit out:

```bash
git commit -m "Fix the timer" -m "Changelog: The timer no longer jumps after a pause."
```

**Checking a change in a browser**: `scripts/headless/` drives headless Chrome over the DevTools protocol with no extra dependencies (screenshots at phone/tablet/laptop sizes, seeding a backup so the real migration runs). See `scripts/headless/example.mjs` and `docs/HANDOVER.md`.

**Picking the project up**: read `docs/HANDOVER.md` first (conventions, release flow, data-model facts, current state, known gaps).

## Android

Needs Android Studio.

```bash
./setup-android.sh   # first time: installs, builds, adds the Android platform
./run_android.sh     # afterwards: builds, syncs and opens Android Studio
```

`android/` is tracked in git (manifest, `MainActivity`, launcher shortcuts in `res/xml/shortcuts.xml`, the widget); local Capacitor plugins live in `plugins/` (`timer-service`, `drive-sync`, `home-widget`, `health-connect`, `device-calendar`). The app needs Android 8 (API 26) or newer, for Health Connect's client library. The project builds with JDK 21 (Android Studio's own, `/opt/android-studio/jbr`).

### What the imported data does

- **Other training** (`activity/externalLoad.ts`): imported activities count toward the load ratio, systemic fatigue and readiness as pseudo-sessions (`workoutsForLoad`, `completedForLoad` in `state.svelte.ts`; never in session lists or counts). Effort comes from average heart rate against your highest (walks, runs, rides, swims, cardio) or a per-kind setting (Settings → Training model → Other training; 0 = not counted), load = minutes × effort^1.2 like a rated session, times a weight.
- **Wellness** card and Home watch line (Body Battery, stress, steps, breathing, VO2max); **Best Sessions** (`analytics/sessionPredictors.ts`: each session's exercises against your own usual vs the day before, rank correlation, says how sure it is); **today's signals** on the readiness card (`analytics/daySignals.ts`, described not instructed); **weekly review** in Week Recap (`analytics/weeklyReview.ts`).
- **AI coach** (`ai/wellnessContext.ts`, `ai/context.ts`): recovery data (brief / standard / full), other training (summary / every activity), derived patterns and weekly reviews, each switchable under What the AI sees with its token cost; health-derived parts only with "Readiness and daily metrics" on.
- **Reminder**: Home note when the newest Garmin value in the app is older than `alerts.wearableDays` (default 60).

### Importing activities (Strava export)

Settings → Data & connections → Import activities reads a Strava archive `.zip`, a Garmin data export `.zip` (nested zips included), or single `.fit`, `.gpx`, `.tcx` (gzipped or not) and `activities.csv` files into the `externalActivities` table (data 3.38). Ids are `strava-<activity id>` or `<source>-<start epoch seconds>`, so importing twice or on two synced devices never duplicates. Imported activities are history only - they are not `Workout`s and never count toward load - and show on History → Activities with a route drawn from a simplified encoded polyline (`track`; no map tiles, so it works offline and leaks no location).

- **Strava sync (Android)**: Settings → Import activities → Strava sync (`src/lib/strava/`, `StravaSyncSettings.svelte`). Strava only completes a login with the app's `client_secret`, and anything in an APK or the public web build is public, so there is **no shipped secret**: each person creates a free Strava API app and types its Client ID and secret in (localStorage key `boulder_tracker_strava`, device-only: not in backups, `portable.ts` or Drive). Login: the consent screen opens through the phone; Strava redirects to `https://<site>/strava-callback.html` (`public/`; the Authorization Callback Domain must be the site's host, shown in the app), which redirects to `bouldertracker://strava?code=...&state=...` (intent filter in the manifest, `parseDeepLink`). Strava rejected a custom-scheme `redirect_uri` for others, hence the https hop. Calls go through `CapacitorHttp` (native, no CORS; the token endpoint is not callable from a web page, so there is no browser version). Tokens last 6 h and the refresh token **rotates** on use, so the renewed ones are saved before anything else can fail. Activities are `GET /athlete/activities?after=` pages of 100 (summary only: no splits, laps or zones, so no `stats`), mapped to the same `strava-<id>` ids and type names as the archive import (`activityFromStrava`), then run through `planImport` like a file import (skips ones matching a logged session or another source). A later Garmin/FIT import of the same activity is skipped as a duplicate but its `stats` (splits, zones, laps...) are handed to the stored Strava copy through `ImportPlan.refresh` under the stored id (`overlap.ts`); name, source and numbers stay Strava's. First sync reads 90 days; later ones start at the newest seen minus two days; "Fetch all history" reads everything. Runs on start, app resume (30 min), pull-to-refresh on Home and "Sync now". Default API limits are 100 non-upload requests per 15 min and 1000 per day. Not tried against the live Strava API or on a phone.
- `src/lib/activity/`: `fit.ts` (own FIT decoder: session summary + GPS/heart-rate records), `gpxTcx.ts`, `track.ts` (simplify, polyline, projection), `zip.ts` (reads by slices, ZIP64, inflate via `DecompressionStream`), `overlap.ts`, `format.ts`; importers in `src/lib/importers/` (`stravaCsvImport.ts`, `activityFiles.ts`).
- Overlap (`overlap.ts`): before importing, an activity is compared with other imported sources (Strava and Garmin both hold the run), logged sessions and planned sessions. Time overlap of at least half of the shorter one counts. Duplicates and time-matched logged sessions are skipped by default (both switchable); a session with no start time only matches by day and kind ("Easy run"), which is shown but never skipped; a planned match is kept and tagged "Was planned".
- Garmin data export (`health/garminExport.ts`, `importers/activityFiles.ts` `readGarminExport`): the whole `.zip` from garmin.com → Account → Data management. Reads `UDSFile_*` (resting HR, steps, stress, Body Battery), `*_sleepData` (score, hours asleep, naps, breathing), `*_healthStatusData` and the HRV-status FIT files in the uploaded-files zips (HRV, 565 nights where the JSON has 301; the FIT `hrv_status_summary` field /128 matched the JSON on 298 of 299 nights), `MetricsMaxMetData_*` (running VO2max), `*_userBioMetrics` (weight, grams) and `*_summarizedActivities` (names, types; durations in ms, distance and climb in cm, calories in kJ). Daily values are `DailyMetricEntry` with `source: "garmin"` and ids `garmin-<metric>-<date>`; a day with a typed or Health Connect value is kept (first source wins); new metrics (steps, stress, Body Battery, breathing, VO2max) get their `MetricDef` on first import (`WEARABLE_METRIC_DEFS`). Activities come from the FIT type-4 recordings (route) named by their summaries, else from the summaries alone; Garmin and Strava copies of the same activity are recognised by time (`overlap.ts`, within one import too).
- How an activity went (`activity/stats.ts`, `ExternalActivity.stats`, `STATS_VERSION`): worked out at import and stored small, since the recording itself isn't kept. From the recording: kilometre splits (foot activities), pace drift (second half of the distance against the first), heart-rate drift, seconds per 10 bpm bin, a workout's own laps (not automatic per-km ones), cadence (doubled for foot activities: the file counts one foot), speed/distance/temperature/power where present; zones in seconds from the records and the zone limits in `*_heartRateZones.json`. From the Garmin summary (`statsOfSummary`): `hrTimeInZone_1..5` (milliseconds, your own zones), `trainingEffectLabel` ("TEMPO"; "UNKNOWN" skipped), `workoutRpe` (a 1-10 rating times ten) and `workoutFeel`, `differenceBodyBattery`, `avgDoubleCadence`, `avgStrideLength` (cm), `elevationLoss` (cm). **Checked against a real export (332 activities, 331 FIT recordings)**: splits for every run/walk/hike, Garmin zone times on 306 activities, rating on 44, label on 192, Body Battery on 299. The export has **no numeric training effect or load** (summaries carry only the label) and no power or temperature in the recordings; `trainingEffect`/`anaerobicEffect` are read from FIT session fields 24/137 for other devices but never appeared. A rating (`rpe`) replaces the heart-rate guess as the activity's effort in `externalEffort`. Importing the same export again refreshes stored activities whose `stats.v` is older than `STATS_VERSION` (`ImportPlan.refresh`, `storage.addExternalActivityStats`); bump `STATS_VERSION` whenever the reading learns something. The AI reads stats through `ai/activityDigest.ts`, each group behind a switch (`aiDetail.fields`, `ai/fieldSwitches.ts` measures what each costs). Deep and REM sleep (`sleep-deep`, `sleep-rem`, minutes) come from `*_sleepData`.
- On the Plan calendar (`planning/calendarActivities.ts`, tunable `plan.calendarActivities`, default on): imported activities are drawn like done sessions (a stand-in `Workout` with id `ext:<id>`, `CalendarSession.activity` set; a tap opens `ActivitySheet`), and take the place of the planned sessions they overlap - by time, or the same kind on the same day, the same `findOverlaps` History's tag uses; the plan itself is not touched. An activity at the time of a logged session, or the lesser copy of one held by two sources, is not drawn.
- Garmin archive (`health/garminArchive.ts`, table `garminArchive`, data 3.39): every row of the export's data files (activity summaries, daily summaries, sleep, health status, hydration, fitness age, VO2max, weight, goals, workouts, personal records...) kept unstructured as `{ id: "<kind>:<key>", kind, key, data }` for questions the import ignores today. Keys are what the row is (activity id, calendar day, ...; a row with nothing to name it is keyed by its content), so importing again or syncing from another device never duplicates: same content is left, changed content replaces, `collapseRecords` reduces overlapping files to the fuller row. Profile, contact, social, consent, device, course and golf files and the FIT recordings are not kept (`ARCHIVE_SOURCES`). Synced like every table (record-level, in each device's doc). A real export: 2,819 records, 6.8 MB minified (activities' `splits`, with coordinates, are 2 MB of it); hashing it takes about 0.1 s. Settings > Import activities shows what is kept and removes it.
- Maps (`activity/mapTiles.ts`, `ActivityMap.svelte`): optional Street (OpenStreetMap), Terrain (OpenTopoMap) and Satellite (EOX Sentinel-2 cloudless) behind a route, free and keyless, off by default (`activities.mapDefault`; last-used style in localStorage `activityMapStyle`). Providers are a registry of tile address templates - the OSM policy asks apps not to hard-code its server - so one can be swapped by editing an entry. Only the few tiles under the route are fetched (never areas in bulk), the credit is always on the map, and the provider is named in the sheet before use. Terms checked in summary only (the sandbox has no network): keep within light personal use; EOX is non-commercial (CC BY-NC-SA 4.0); the tile addresses were not tested against the live servers.
- Checked against a real 329-activity Strava archive: all decode, 206 have a route. Garmin exports are read as recordings only so far (HRV, sleep and the JSON summaries are not read).

### Health Connect

Settings → Data & connections → Health Connect reads resting heart rate, weight and sleep (read-only) and stores one value per day: `rhr`, `bodyweight` and `sleep-duration` (hours). Values typed by hand win; imported entries carry `source: "health-connect"` and fixed ids, so a second importing device doesn't duplicate them through sync. Logic: `src/lib/health/` (tested); native side: `plugins/health-connect` (Kotlin). Health Connect requires a privacy policy to grant access - the plugin's rationale screen opens `privacy.html#health-connect`.

### Google Drive sync - one-time setup

Sync (Settings → Data & connections → Sync & backup) uses each user's own Google Drive app folder; there is no server. Google only hands out Drive access to apps registered in a Google Cloud project, so once:

1. [Google Cloud console](https://console.cloud.google.com) → create a project (e.g. "Boulder Tracker").
2. *APIs & Services → Library* → enable **Google Drive API**.
3. *Google Auth Platform* (OAuth consent screen) → set it up as **External**, with an app name and your email. Under *Audience*, either add your Google account as a test user (in *Testing*, Google asks you to sign in again every 7 days) or **publish** it - `drive.appdata` is a non-sensitive scope, so publishing needs no review.
4. *Clients* → create an **Android** OAuth client: package name `com.nzumbusch.bouldertracker`, and the SHA-1 of the key the APK is signed with. For debug builds from a machine: `keytool -list -v -keystore ~/.android/debug.keystore -storepass android -alias androiddebugkey`. Each signing key (another computer, a release key) needs its own Android client in the same project.

No client ID goes into the code - Play services matches the app by package name and signature. How sync works: `src/lib/sync/` (`merge.ts`, `syncEngine.ts`, `driveSync.svelte.ts`).

## Deployment

Pushing to `main` builds the app and deploys it to GitHub Pages (`.github/workflows/deploy.yml`), served at https://bouldertracker.nathanzumbusch.de/. The build uses a relative base path, so the same `dist/` works on Pages and inside the Android app.

### Web app (PWA)

`vite-plugin-pwa` (in `vite.config.js`) writes the manifest and a service worker that precaches the whole build, so the installed app opens offline. A new deploy shows a "Reload" toast rather than switching under a running session (`src/lib/pwa/pwa.ts`); the service worker is not registered inside the Android app. Home-screen icons are PNGs in `public/icons/`, rendered by `node scripts/generate-pwa-icons.mjs`.

What the web app can't do, on iOS in particular: scheduled reminders, timer beeps with the screen locked (keep the screen on - Settings → Sessions & timer → Live sessions), Drive sync, widgets and shortcuts (Android only). On iPhone the Home Screen app has its own storage, separate from Safari's.

### Android app updates

The same workflow builds a signed release APK and publishes it with `android/version.json` under https://bouldertracker.nathanzumbusch.de/android/. The app checks that file on start (Settings → About & Help → App updates), offers newer builds on Home, downloads the APK, checks its SHA-256 and opens Android's installer (`plugins/app-updater`, `src/lib/update/`). The build number is the commit count on `main`, so CI builds and Android Studio builds of the same commit match.

Two channels, chosen in the app (Settings → About & Help → App updates): **Testing** gets every push to `main` (`/android/`); **Stable** only promoted builds (`/android/stable/`). To promote: Actions → "Deploy web app and Android update to Pages" → Run workflow → mode `promote`. It takes the test build that's live - the exact APK, checked against its SHA-256 - and stores it as the assets of the `stable-channel` release, which every deploy copies back into the site. New installs default to Stable; a device switched to Stable while ahead of it waits for the next stable build newer than its own (Android can't downgrade).

Signing needs four repository secrets (Settings → Secrets and variables → Actions); without them only the web app deploys:

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | `base64 -w0 ~/.android/debug.keystore` (the key the installed app is signed with) |
| `ANDROID_KEYSTORE_PASSWORD` | `android` for the debug keystore |
| `ANDROID_KEY_ALIAS` | `androiddebugkey` |
| `ANDROID_KEY_PASSWORD` | `android` |

It must stay the same key: Android only installs an update signed like the installed app, and the Drive OAuth client is registered for that key's SHA-1. Locally, release builds without these variables are signed with the debug key too.

## Where things live

```
src/
  App.svelte              screen switch, bottom nav, app-wide modals
  components/
    dashboard/            Home: a component per card in home/, a sheet per row in home/details/
    plan/                 planner, blocks, goals, AI Coach
    workout/              the workout modal (view / edit), live session, timer, start screen
    history/, sends/      History tab: sessions and outdoor sends
    analytics/            Analytics screen and its panels
    settings/             Settings screens
    common/               shared sheets and modals
  lib/
    state.svelte.ts       trainingState: the app-wide facade over the stores
    stores/               reactive stores per domain (workouts, planning, catalog, …)
    storage/              persistence (IndexedDB on web, a JSON file on Android) and data migrations
    types.ts              the data model
    analytics/            load formulas, ACWR, readiness, progress
    planning/             week projection, schedule, durations, block outlook
    ai/                   prompts, reply validation, change planning
    session/              live-session logic
    preferences/          device settings, tunables
    weather/, sends/, goals/, alerts/, notifications/, timer/, share/, …
```

Most logic is in plain TypeScript modules under `src/lib/` with tests next to them; components mostly render it.

### Data and migrations

Stored data carries a version (`DATA_EXPORT_VERSION` in `src/lib/constants.ts`). On startup, older data, including imported backups, is upgraded step by step by `src/lib/storage/migrations.ts`. A backup is kept, and the upgrade is rolled back if its safety checks fail. A shipped migration step is never changed afterwards; a new one is added instead.

Weeks that follow their phase aren't stored. They're projected from the phase's typical week until you edit them, and only then written out (see `src/lib/planning/weekProjection.ts`).

## Licence

[MIT](LICENSE). Weather data by [Open-Meteo.com](https://open-meteo.com) (CC BY 4.0).
