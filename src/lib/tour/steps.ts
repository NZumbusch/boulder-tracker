import { Capacitor } from "@capacitor/core";
import type { ViewType } from "../types";
import { DEMO_CIRCUIT_SESSION_ID } from "./demoData";
import { settingsPath } from "../settings/tree";

/**
 * The launch tour, in order: one list of plain data, so adding, removing
 * or rewording a stop never touches the tour's machinery.
 *
 * `target` names a `data-tour="…"` attribute on the screen `view`; the
 * overlay spotlights that element and places the text beside it. A step
 * without a target, or whose target isn't on screen (a Home card the user
 * hid), shows its text in the middle instead - so a missing anchor can
 * never break the tour, only make that one step less pointed.
 */
export interface TourStep {
  view: ViewType;
  target?: string;
  /** A demo session to show in the session viewer for this step (closed again on the next). */
  openWorkout?: string;
  title: string;
  body: string;
  /** Only on the Android app (home-screen widgets live there). */
  androidOnly?: true;
}

const ANDROID = Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";

export const TOUR_STEPS: TourStep[] = ([
  {
    view: "home",
    title: "A quick tour",
    body: "This is an example climber's training: two months of sessions, a plan and a trip coming up. It's only for the tour - nothing here is saved, and your own data comes back when it ends.",
  },
  {
    view: "home",
    target: "home-today",
    title: "Today",
    body: "Today's planned sessions. Start one live with timers, or hold it to log it as planned, move it or skip it.",
  },
  {
    view: "home",
    target: "home-readiness",
    title: "Readiness",
    body: "How ready you are to train hard today and the main reason, from recent fatigue, training load and (if you log them) sleep and HRV. Tap the line for the whole picture, and to log the night.",
  },
  {
    view: "home",
    target: "home-checkIn",
    title: "Check in",
    body: "The small daily things as chips: how an open pain issue feels today, your bodyweight, your habits. Each is a tap or two.",
  },
  {
    view: "home",
    target: "home-thisWeek",
    title: "This week",
    body: "Sessions done, minutes and load against the plan. Tap the title for the training mix and your weekly targets. The (?) buttons around the app explain terms like load and the load ratio.",
  },
  {
    view: "home",
    target: "home-rows",
    title: "The rest, a line each",
    body: `Last week, the phase, your next goal, progress, recent sessions and the weather. Tap a line to open it. ${settingsPath("home")} sets which ones show and their order.`,
  },
  {
    view: "home",
    target: "home-quicklog",
    title: "Log…",
    body: "Log pain, bodyweight, an outdoor send or a test result without leaving Home.",
  },
  {
    view: "plan",
    target: "plan-calendar",
    title: "The plan at a glance",
    body: "Every week of the year, coloured by its training phase. Tap a week to open it below.",
  },
  {
    view: "plan",
    target: "plan-phase",
    title: "Phases",
    body: "The phase the week follows, with its typical sessions - shown dashed until you change one, which saves just that session. Tap the phase name to open the Phases page on that day: phases are ranges of days, so one can start mid-week.",
  },
  {
    view: "plan",
    target: "plan-sessions",
    title: "The week's sessions",
    body: "Tap a session to see it, start it or edit it. + adds one on the day picked in the strip, and Arrange moves sessions between days.",
  },
  {
    view: "plan",
    target: "plan-view",
    title: "Weeks or calendar",
    body: "Weeks shows the phases and the selected week's sessions; Calendar has Day, Week, Month and Year views - your phone's events beside the sessions, drag a session to move it, and a View button for the layout and for greying the phone's events. Each opens on the day or session you were on.",
  },
  {
    view: "plan",
    target: "plan-planb",
    title: "Plan B",
    body: "For days that could go either way - outdoor if it's dry, otherwise the board. Plan B holds the other version of those days; pick one when you know, and until then the likely one counts. Make one from a session's menu or the week's ⋯ menu.",
  },
  {
    view: "plan",
    target: "workout-circuit",
    openWorkout: DEMO_CIRCUIT_SESSION_ID,
    title: "Circuits and supersets",
    body: "Exercises done one after another in rounds: a core circuit, or antagonist work in the rests between hard sets. Each exercise has its own time or reps (45 s of planche, 10 s of front lever, 8 pull-ups) and can have its own rest after it; the circuit sets the rounds and the rest between them. Make one with Circuit in the session editor, then in a live session tap Start circuit: holds count down, reps get a Done button. Save a circuit to reuse it.",
  },
  {
    view: "plan",
    target: "plan-blocks",
    title: "Phases and goals",
    body: "A timeline of every phase, and the competitions and outdoor trips they lead up to. Tap one, then drag its ends to change the days, or split it, move it with everything after it, or repeat a cycle such as three weeks Strength then a Deload week. Days with no phase are listed so you can fill them. Goals are added here; Plan shows them in gold on their days and Home counts down to the next one.",
  },
  {
    view: "plan",
    target: "plan-ai",
    title: "AI coach",
    body: "Copies a prompt with your plan and history for ChatGPT, Claude or Gemini. Paste the reply back and you get a list of changes to tick through - phases, weeks, Plan Bs, circuits. Nothing is sent anywhere by the app itself.",
  },
  {
    view: "add",
    target: "add-start",
    title: "Start a session",
    body: "Start here for a live session: add exercises as you go, with a stopwatch, rest timers, interval timers and a round-by-round timer for circuits.",
  },
  {
    view: "add",
    target: "add-past",
    title: "Past session, test, timer",
    body: "Log a session you already did, record a test like max pull-ups, or open the timer without a session. From any screen, hold the + for the same choices and to add to the plan."
  },
  {
    view: "history",
    target: "history-list",
    title: "History",
    body: "Every completed session, by month. Tap one to see what you did, edit it, duplicate it or share it as an image.",
  },
  {
    view: "history",
    target: "history-tabs",
    title: "Sends",
    body: "Your outdoor ascents with a grade chart. Log them one by one or import your 8a.nu export.",
  },
  {
    view: "analytics",
    target: "analytics-insights",
    title: "Worth a look",
    body: "What your numbers say right now, in plain words: whether to push or rest (load ratio, fatigue, and what the rest of the week would do to it), new bests, test results, plan adherence, and what you've neglected. Tap a finding for the chart behind it; each tab has its own findings above its charts.",
  },
  {
    view: "analytics",
    target: "analytics-range",
    title: "Looking back",
    body: "The charts cover a window you pick. Swipe sideways to page through earlier ones.",
  },
  {
    view: "analytics",
    target: "analytics-load",
    title: "Load over time",
    body: "Weekly load against the plan, with the acute:chronic ratio that warns when you ramp up too fast. Tap a column for that week's details.",
  },
  {
    view: "analytics",
    target: "analytics-tabs",
    title: "Four tabs, four questions",
    body: "Overview: how the window went and what needs a look. Training: your mix and the plan. Recovery: fatigue, sleep, HRV, bodyweight and pain. Progress: tests, exercises and sends.",
  },
  {
    view: "settings",
    target: "settings-setup",
    title: "Make it yours",
    body: "Under Training setup: exercises, saved circuits, categories and the sessions each phase starts with - including switching between the Getting started and Advanced sets.",
  },
  {
    view: "settings",
    target: "settings-sessions",
    title: "Timer, sound and voice",
    body: "How the timer beeps (four styles, your volume) and, if you like, says the next exercise out loud - also with the screen off. Search at the top finds any setting by name.",
  },
  {
    view: "settings",
    target: "settings-ai",
    title: "AI & coach",
    body: "What the AI coach should know about you (height, injuries, goals), a short memory it keeps between chats - AI-proposed notes are only saved once you tick them - and what it gets to see.",
  },
  {
    view: "settings",
    target: "settings-data",
    title: "Back up and connect",
    body: "Everything lives only on this device. Export a backup now and then (it's one file), or turn on Google Drive sync on Android. Health Connect, calendar and PDF exports and the home-screen widgets are here too.",
  },
  {
    view: "home",
    title: "That's the tour",
    body: `Close this and your own data is back. A good start: pick a phase for this week in Plan, or tap + to log a session. You can replay the tour from ${settingsPath("about")}.`,
  },
] as TourStep[]).filter((s) => !s.androidOnly || ANDROID);
