import { settingsPath, type PageId } from "../settings/tree";

/**
 * Short explanations of the app's training terms, opened from the (?)
 * buttons next to them (`InfoButton` → `InfoSheet`). One place, so a
 * formula change means one text to update - keep them in step with
 * `lib/analytics/load.ts`, `loadAnalytics.ts` and `proMetrics.ts`.
 */
export type TermId =
  | "load"
  | "acwr"
  | "monotony"
  | "fingerLoad"
  | "fatigue"
  | "mix"
  | "phases"
  | "tests"
  | "notSaved"
  | "planB"
  | "rhr"
  | "rampRate"
  | "tokens"
  | "readiness";

export interface Term {
  title: string;
  paragraphs: string[];
  /** The Settings page where what the term describes can be changed; the sheet offers a link to it. */
  where?: PageId;
}

export const GLOSSARY: Record<TermId, Term> = {
  load: {
    title: "Load",
    paragraphs: [
      "Load is one number for how hard a session was: how hard the whole session felt (0–10, asked after the session) times its training minutes. Breaks don't count. This is the session-RPE method (Foster), the most studied way to measure training load from how it feels, and it works for climbing and strength sessions as well as endurance.",
      "As a guide: 90 minutes that felt hard (5) is a load of 450, the same at very hard (7) 630. The number only means something next to your own other sessions and weeks.",
      "Planned load is each exercise's planned minutes times its planned intensity (1–10), so plan and done are on the same scale: a done session shows its rated load, a planned one its planned load. Imported activities use their watch rating or heart rate the same way.",
      "The per-area ratings (fingers, arms, core, whole body) don't change the load: they say where the session went, and feed fatigue and readiness. Sessions before 2 Jan 2027 use the old load formula: they keep the number they had (worked out from those area ratings) and are not converted, so charts that show them say so.",
    ],
  },
  acwr: {
    title: "Load ratio (this week vs usual)",
    where: "model",
    paragraphs: [
      "Your load lately against your usual week: two running averages of your daily load, one over about a week and one over about four weeks, with the most recent days counting most (the EWMA method). Tap the chip on Home to see the weeks behind it. It shows whether you're doing much more (or less) than you're used to.",
      "Around 0.8–1.3 is about usual. Above about 1.5 is well above usual, worth knowing about, especially for fingers. Below 0.8 is less than usual, which is fine for a rest week. It is context, not a warning sign: studies haven't shown that steering by this ratio prevents injuries, so readiness only takes a little off for it, and how your fingers feel counts for more.",
      `It needs about four weeks of logged sessions before it's meaningful. You can change the zones under ${settingsPath('model')}.`,
    ],
  },
  tests: {
    title: "Tests",
    where: "benchmarks",
    paragraphs: [
      "A test is something you repeat now and then to see whether you are improving: a max hang, max pull-ups, a one-rep max. Each records a result (the number you are chasing) and whatever else matters: the edge depth, the hang time, the load or the reps - every value is kept.",
      "In the chart you choose how to look at them: all results, only some (no added weight, 10 kg or more, a 20 mm edge), one line per weight or edge, the best per week or month, or one value against another - reps against weight, best reps at each weight. Save a view with the test and it can show on Home.",
      "Plan a test inside a session (Test in the session editor, or Add → test while you train), setting beforehand whatever the test is to be done at - the reps to find a heaviest single, a weight to find the reps - and enter the result when you do it; it is saved as a result linked to that session. The Progress tab charts each test, and \"All tests\" shows every one as % change since its first result. The AI sees your results and when each test is due (6 weeks by default, changeable under Reminders), and can schedule one for you.",
    ],
  },
  monotony: {
    title: "Monotony & strain",
    paragraphs: [
      "Monotony is how evenly your load is spread over the week: the average daily load divided by how much it varies. Hard days mixed with easy and rest days keep it low.",
      "Above 2 means too few easy days. Strain is the week's load times its monotony, so a big week with no easy days scores highest.",
    ],
  },
  fingerLoad: {
    title: "Finger load",
    paragraphs: [
      "The load from just the categories you pick in the card's Categories picker, so you can see one kind of stress on its own.",
      "It starts with the finger-heavy categories (hangboard, limit bouldering, board…) for finger load - pick others to follow arms, core or anything else.",
    ],
  },
  fatigue: {
    title: "Fatigue",
    where: "model",
    paragraphs: [
      "After each session you rate how much that session took out of your fingers, arms, core and whole body (1–10) - what it added, not how you feel overall. Each rating fades over the next days: by default it halves every 3 days, fingers every 4 (tendons and pulleys recover more slowly).",
      "The fatigue shown today is what's left of every recent session, stacked: each session uses up its share of the capacity that's still free, so two medium sessions read about 7.5 rather than 10, and the reading only nears 10 when sessions really pile up. Rest days count as nothing, so it falls while you rest and climbs when sessions come close together. 7 or more means that area still needs rest.",
      `The fade speeds, and an option to soften how stacked sessions add up, are under ${settingsPath('model')}.`,
    ],
  },
  mix: {
    title: "Training mix",
    where: "exercises",
    paragraphs: [
      "How your training time splits across categories (technique, power, fingers, strength…). Done is what you logged; planned adds the sessions still to come.",
      `Categories come from each exercise's type and can be edited under ${settingsPath('exercises')}.`,
    ],
  },
  phases: {
    title: "Phases & blocks",
    where: "phases",
    paragraphs: [
      "A phase is a kind of training (Capacity, Strength, Power…) with a typical set of sessions, which appear on the days it covers.",
      "A training block puts a phase on a run of days - it can start or end mid-week, so a week can hold two. Phases are edited on the Phases page: a timeline where you drag a phase's ends, split it, move it or repeat a cycle (open it with the phases button in Plan, or by tapping a phase name on the week card). You can still change any single session; only that session is affected.",
      `The phases' sessions can be edited under ${settingsPath('phases')}, where you can also switch between the Getting started and Advanced sets.`,
    ],
  },
  notSaved: {
    title: "Not saved yet",
    paragraphs: [
      "A dashed session comes straight from its phase. It stays that way, following the phase, until you log it, change it, move it or delete it - then it is saved on its own.",
      "The rest of the week keeps following the phase, so changing Monday never freezes Thursday. A day that has passed is saved as it was planned, so your history doesn't change when the phase does.",
    ],
  },
  planB: {
    title: "Plan B (uncertain days)",
    paragraphs: [
      "Some days could go either way: outdoors if it is dry, otherwise the board. Plan A is the version you expect; Plan B holds the other one.",
      "Pick one when you know. Until then the likely one counts towards the week's planned load. You make a Plan B from a session's menu or the week's ⋯ menu.",
    ],
  },
  rhr: {
    title: "Resting heart rate (RHR)",
    paragraphs: [
      "Your heart rate when you are calm, in beats per minute. It comes from your watch through Health Connect, or from what you enter by hand.",
      "What matters is how it compares with your own usual level: several beats above it for a few days often goes with tiredness, illness or poor sleep. Lower is better here, so a falling line is good news.",
    ],
  },
  rampRate: {
    title: "Ramp rate",
    paragraphs: [
      "How much this week's load grew compared with the week before, as a percentage. +10% means one tenth more than last week.",
      "A jump of more than about 10% from one week to the next is flagged: fast increases are when finger and shoulder injuries tend to happen. After a rest week a large percentage is normal, so look at it together with the acute:chronic ratio.",
    ],
    where: "model",
  },
  tokens: {
    title: "Tokens (prompt size)",
    paragraphs: [
      "An AI model reads text in pieces called tokens, roughly three quarters of a word each. The number shows how long the prompt is.",
      "A longer prompt costs more when you pay per use and may not fit in a free chat. You can leave things out under What the AI sees.",
    ],
    where: "aiSharing",
  },
  readiness: {
    title: "Readiness",
    paragraphs: [
      "One score, 0 to 100, for how ready you are to train hard today. It starts at 100 and loses points for recent fatigue, a sharp jump in load, open pain and, if you log them, poor sleep or a dip in heart-rate variability.",
      "Tap the ring on Home to see what moved it. It is a guide for the day, not a verdict: how your fingers feel counts for more.",
    ],
    where: "model",
  },
};
