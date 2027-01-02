# Load model: session RPE, the load ratio as context, finger recovery (2027-01-02)

Why load changed, what it is now, what rests on which evidence, and the judgment calls. Triggered by a review of
a real backup (kept out of the repo, as always) that found load "seems very random".

## What was wrong

- **Session load** was `minutes x (weighted area ratings)^1.2` (`calculateLoadFactor`). The weights (fingers 40%,
  arms 30%, core 10%, systemic 20%) and the exponent had no source, and the length was effectively counted twice.
  In practice load moved almost only with minutes; the ratings barely changed it.
- **Planned load** (`minutes x intensity^1.2`) and imported activities used the same exponent - a different scale
  from anything published.
- **Load ratio (ACWR)** used rolling 7-day and 28-day sums: one long session jumped the ratio up when it entered a
  window and dropped it off a cliff on day 8 and day 29. Rolling ratios are also mathematically coupled (the acute
  week is part of the chronic weeks). It was shown with a red "high risk" zone and injury wording.
- **Readiness** took up to 25 points off for the ratio.

## What it is now

| Piece | Now | Evidence |
| --- | --- | --- |
| Session load | `sessionRpe x training minutes` (`sessionLoad`): one CR-10 question in the rating sheet, "How hard was the session, overall?", linear, breaks never count | Session-RPE method, Foster et al. 2001 (J Strength Cond Res, PMID 11708692); validity across sports, Haddad et al. 2017 (doi:10.3389/fnins.2017.00612); resistance training, Sweet et al. 2004 (doi:10.1519/14153.1); rated ~30 min after, McLaren et al. 2016 (doi:10.1123/ijspp.2015-0223) - the sheet comes at the end, close enough |
| CR-10 anchors | 0 Rest, 1 Very very easy, 2 Easy, 3 Moderate, 4 Somewhat hard, 5 Hard, 7 Very hard, 10 Maximal (`CR10_ANCHORS`) | Foster 2001's modified Borg CR-10 |
| Area ratings | kept, still feed fatigue and readiness per area; no longer in load | Differential RPE (separate local/central ratings) carries information a single number hides, McLaren et al. 2017 (doi:10.1016/j.jsams.2016.06.011) |
| Planned load | `minutes x planned intensity`, same scale as done | Same method, so plan vs done compare |
| Imported activities | `minutes x effort x weight`, linear | Same method |
| Load ratio | EWMA, acute lambda 2/8, chronic lambda 2/29, fixed 90-day window (`ACWR_LOOKBACK_DAYS`); acute/chronic shown per week (x7) | Williams et al. 2017 (doi:10.1136/bjsports-2016-096589), Murray et al. 2017 (doi:10.1136/bjsports-2016-097152); coupling, Lolli et al. 2019 (doi:10.1136/bjsports-2017-098110) |
| How the ratio is shown | context only: Below / About / Above / Well above usual, no red, no injury wording | The ratio's injury link is contested and steering by it is not shown to prevent injury: Impellizzeri et al. 2020 (doi:10.1123/ijspp.2019-0864); the original claims, Gabbett 2016 (doi:10.1136/bjsports-2015-095788), Hulin et al. 2016 (doi:10.1136/bjsports-2015-094817) |
| Readiness | ratio takes at most 10 points (`MAX_ACWR_PENALTY`, was 25); the ratings-based fatigue keeps its weight | Subjective measures track load and recovery better than objective ones, Saw et al. 2016 (doi:10.1136/bjsports-2015-094758); monitoring consensus, Bourdon et al. 2017 (doi:10.1123/IJSPP.2017-0208) |
| Finger recovery | its own half-life, 4 days by default (others 3), setting `fatigue.fingerHalfLifeDays` (1-10) | Tendon collagen synthesis stays up for about 3 days after loading, Miller et al. 2005 (doi:10.1113/jphysiol.2005.093690), Magnusson et al. 2010 (doi:10.1038/nrrheum.2010.43); climbing finger overuse, Quarmby et al. 2023 (doi:10.3389/fspor.2023.1269870) - indirect, hence a setting |
| Monotony and strain | already there (`proMetrics.ts`, Strain panel) - left as they were | Foster 1998 (doi:10.1097/00005768-199807000-00023) |
| Free Bouldering kind | optional Limit / Flash / Volume / Social on the exercise (`ExerciseValues.boulderKind`), Training Mix shows done time by kind | Intensity, more than volume, goes with climbing finger injuries, Quarmby et al. 2023; Saeterbakken et al. 2024 (doi:10.1186/s40798-024-00677-w) |

References checked through PubMed where they are indexed there.

## Judgment calls (log)

1. **Past sessions keep their load** (Nathan, 2027-01-02). A session rated before `sessionRpe` existed has no
   overall rating, so its `loadFactor` stays; re-timing it in the sheet uses the old formula (`retimedLoad`) unless
   an overall rating is picked, which switches it to the new one. The scales are close (about 5-8 points per
   minute at a middling session either way), so charts don't break at the switch.
2. **Imported activities changed backwards too.** Their load is computed on read, not stored, so dropping the
   exponent lowers every past activity's load (about a quarter at effort 5). Accepted: keeping a second formula
   for them alone would be worse than a one-off step that the ratio's 90-day window absorbs.
3. **A completed session with load 0** (a session that was saved without a rating) is left alone - same rule as 1.
   Re-rating it fixes it.
4. **Saving a new session needs the overall rating.** Without it there is no load; the sheet scrolls to the
   question and says so. A legacy session can still be saved without one (it keeps its number).
5. **Finger half-life 4 days** rests on tendon-turnover physiology, not on a climbing study of fatigue decay;
   that is why it is a setting with a wide range.
6. **The ratio's zone thresholds** (0.8 / 1.3 / 1.5) are kept as the boundaries of "usual", only renamed - they come
   from the same literature that is contested, and now describe, not warn.
7. **Overrun** (session longer than planned): not built. The AI coach already sees planned vs actual minutes;
   Nathan saw no use in more.
8. **Where a session was**: not guessed from the weekday or the last session - a wrong place is worse than none,
   and weekdays don't separate gyms for someone who trains in two cities. The rating sheet offers saved places in
   one tap instead, only when the session has none.
9. **Garmin activities missing**: Home now says when Garmin activities end more than 14 days before the rest of the
   Garmin data (`WEARABLE_ACTIVITY_GAP_DAYS`), under the same switch as the Garmin data age note.
10. **Benchmarks**: nothing new - the test reminder (Reminders, every 6 weeks by default) and the AI's view of due
   tests already cover it.

## Checked

- Unit tests for every formula (`load.test.ts`, `loadAnalytics.test.ts`, `readiness.test.ts`, `externalLoad.test.ts`,
  `boulderKindMinutes.test.ts`, `alerts.test.ts`); the incremental readiness model stays exact (`incremental.test.ts`).
- Headless, on the real backup (outside the repo): the startup migration, old loads unchanged, the rating sheet
  (picking 6 on a 201-minute session gives 1206; saving a new one without a rating is stopped), the ratio band and
  legend, the Garmin note, the place chips (saved with the session). No page errors.
- **Not tried on a phone.**
