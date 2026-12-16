/**
 * The shape of Settings: a handful of sections, each a list of pages (a
 * section with a single page opens it directly). One place that knows the
 * names, so the screens, the search and every "Settings → …" mentioned in
 * the app's own text agree - rename a page here and they all follow.
 */
export type SectionId = "setup" | "display" | "sessions" | "health" | "habits" | "reminders" | "ai" | "data" | "about";

export type PageId =
  | "exercises" | "circuits" | "phases" | "benchmarks" | "values" | "targets"
  | "general" | "units" | "home" | "planCalendar" | "history"
  | "live" | "timer" | "sounds"
  | "model" | "pain" | "weather"
  | "habits" | "bodyGoals" | "mealPlans"
  | "reminders"
  | "coach" | "aiSharing" | "aiDirect"
  | "sync" | "activityImport" | "healthConnect" | "deviceCalendar" | "exports" | "widgets"
  | "about";

/** What the running app can offer; pages that need more are left out of the lists. */
export interface SettingsContext {
  /** The Android app (not the browser). */
  native: boolean;
  /** Home-screen widgets can be added (Android). */
  widgets: boolean;
  /** Health Connect is available on this device. */
  healthConnect: boolean;
  /** The phone's calendars can be read (Android). */
  deviceCalendar: boolean;
  /** The screen can be kept awake (the Screen Wake Lock API). Absent means yes. */
  wakeLock?: boolean;
}

export interface SettingsPage {
  id: PageId;
  label: string;
  hint: string;
  icon: string;
  /** Needs the capability of the same name in the context. */
  needs?: keyof SettingsContext;
}

export interface SettingsSection {
  id: SectionId;
  label: string;
  hint: string;
  icon: string;
  pages: SettingsPage[];
}

export const SETTINGS_SECTIONS: SettingsSection[] = [
  {
    id: "setup",
    label: "Training setup",
    hint: "Exercises, circuits, phases, tests, value types",
    icon: "ic:baseline-tune",
    pages: [
      { id: "exercises", label: "Exercises & categories", hint: "Your exercise library and the analytics categories", icon: "ic:baseline-fitness-center" },
      { id: "circuits", label: "Circuits", hint: "Saved circuits and supersets", icon: "ic:baseline-loop" },
      { id: "phases", label: "Phases & templates", hint: "Training phases and the sessions each one starts with", icon: "ic:baseline-calendar-month" },
      { id: "benchmarks", label: "Tests", hint: "Max hang, pull-ups, holds - what each records, how often to retest, and how", icon: "ic:baseline-bar-chart" },
      { id: "targets", label: "Weekly targets", hint: "Sessions, load range, finger days and time split you aim for", icon: "ic:baseline-flag" },
      { id: "values", label: "Value types", hint: "Weight, reps, time, edge depth or your own - used by exercises and tests", icon: "ic:baseline-tune" },
    ],
  },
  {
    id: "display",
    label: "App & display",
    hint: "Theme, units, Home, history and analytics",
    icon: "ic:baseline-color-lens",
    pages: [
      { id: "general", label: "Look & feel", hint: "Theme, text size, cards, navigation, help buttons, motion", icon: "ic:baseline-palette" },
      { id: "units", label: "Units", hint: "Weight, temperature, grades, speed", icon: "ic:baseline-straighten" },
      { id: "home", label: "Home", hint: "Which cards show and in what order, quick log, list lengths", icon: "ic:baseline-home" },
      { id: "planCalendar", label: "Plan calendar & day", hint: "Week grid look, week as a list, phase strip, when a new day starts", icon: "ic:baseline-calendar-month" },
      { id: "history", label: "History & Analytics", hint: "Analytics cards, recovery chart, sends chart", icon: "ic:baseline-bar-chart" },
    ],
  },
  {
    id: "sessions",
    label: "Sessions & timer",
    hint: "Live sessions, timer, sounds and voice",
    icon: "ic:baseline-timer",
    pages: [
      { id: "live", label: "Live sessions", hint: "Added exercises, screen, notification, haptics", icon: "ic:baseline-play-circle-outline" },
      { id: "timer", label: "Timer", hint: "Countdown warnings, screen and background alerts, rest and get-ready time", icon: "ic:baseline-timer" },
      { id: "sounds", label: "Sound & voice", hint: "How much the timer speaks up, beep style and volume, spoken exercises", icon: "ic:baseline-volume-up" },
    ],
  },
  {
    id: "health",
    label: "Model & health",
    hint: "Readiness model, pain check-ins, weather and outdoor",
    icon: "ic:baseline-healing",
    pages: [
      { id: "model", label: "Training model", hint: "Readiness, ACWR zones, fatigue recovery, rest-day alert", icon: "ic:baseline-tune" },
      { id: "pain", label: "Pain check-ins", hint: "Home, after sessions, reminder, when to ask to close", icon: "ic:baseline-healing" },
      { id: "weather", label: "Places, weather & outdoor", hint: "Home, crags, gyms, conditions, trips", icon: "ic:baseline-cloud" },
    ],
  },
  {
    id: "habits",
    label: "Habits & food",
    hint: "Daily habits, weight and habit goals, meal plans",
    icon: "ic:baseline-restaurant",
    pages: [
      { id: "habits", label: "Habits", hint: "What you track each day - creatine, protein, water, energy - and how", icon: "ic:baseline-checklist" },
      { id: "bodyGoals", label: "Goals", hint: "Where your bodyweight should go and your daily habit targets, for all the time or one phase", icon: "ic:baseline-flag" },
      { id: "mealPlans", label: "Meal plans", hint: "A simple plan of meals for training, rest and trip days", icon: "ic:baseline-restaurant-menu" },
    ],
  },
  {
    id: "reminders",
    label: "Reminders & nudges",
    hint: "Notifications and the nudges Home gives",
    icon: "ic:baseline-notifications",
    pages: [{ id: "reminders", label: "Reminders & nudges", hint: "Notifications, retest and backup nudges", icon: "ic:baseline-notifications" }],
  },
  {
    id: "ai",
    label: "AI & coach",
    hint: "What the coach remembers and what it sees",
    icon: "ic:baseline-psychology",
    pages: [
      { id: "coach", label: "Coach notes", hint: "About me, standing goal and what the coach remembers", icon: "ic:baseline-psychology" },
      { id: "aiSharing", label: "What the AI sees", hint: "What goes into the prompts, and how far back", icon: "ic:baseline-visibility" },
      { id: "aiDirect", label: "Direct AI connection", hint: "Optional: your own API key, so the app asks Claude, ChatGPT or Gemini itself - with the cost shown first", icon: "ic:baseline-bolt" },
    ],
  },
  {
    id: "data",
    label: "Data & connections",
    hint: "Sync, backup, imports, Health Connect, phone calendar, exports, widgets",
    icon: "ic:baseline-cloud-sync",
    pages: [
      { id: "sync", label: "Sync & backup", hint: "Google Drive sync, backups, settings file, start over", icon: "ic:baseline-cloud-sync" },
      { id: "activityImport", label: "Import activities", hint: "Runs, rides and walks from a Strava or Garmin export, or FIT, GPX and TCX files", icon: "ic:baseline-directions-run" },
      { id: "healthConnect", label: "Health Connect", hint: "Resting heart rate, weight and sleep from your watch", icon: "ic:baseline-monitor-heart", needs: "healthConnect" },
      { id: "deviceCalendar", label: "Phone calendar", hint: "Your sessions in a calendar of your own, and your calendar's events beside the plan", icon: "ic:baseline-edit-calendar", needs: "deviceCalendar" },
      { id: "exports", label: "Calendar & PDF", hint: "Your plan in your calendar, a printable PDF", icon: "ic:baseline-swap-horiz" },
      { id: "widgets", label: "Widgets", hint: "Today, readiness, this week and quick log for the home screen", icon: "ic:baseline-widgets", needs: "widgets" },
    ],
  },
  {
    id: "about",
    label: "About & Help",
    hint: "Tour, install on iPhone, contact, privacy policy",
    icon: "ic:baseline-info",
    pages: [{ id: "about", label: "About & Help", hint: "Tour, install on iPhone, contact, privacy policy", icon: "ic:baseline-info" }],
  },
];

/**
 * Page ids that used to exist, or that people may still hold (a saved link, a note, a tour step), and where they open
 * now. A request for an id nobody knows opens nothing instead of throwing.
 */
const PAGE_ALIASES: Record<string, PageId> = {
  timerSound: "sounds",
  timerSounds: "sounds",
  voice: "sounds",
  sound: "sounds",
  audio: "sounds",
  phaseTemplates: "phases",
  templates: "phases",
};

/** The page an id (current or an old alias) stands for, or null. */
export function resolvePageId(id: string | null | undefined): PageId | null {
  if (!id) return null;
  if (SETTINGS_SECTIONS.some((s) => s.pages.some((p) => p.id === id))) return id as PageId;
  return PAGE_ALIASES[id] ?? null;
}

/** A page and the section it is in. */
export function findPage(id: PageId): { section: SettingsSection; page: SettingsPage } {
  for (const section of SETTINGS_SECTIONS) {
    const page = section.pages.find((p) => p.id === id);
    if (page) return { section, page };
  }
  throw new Error(`Unknown settings page: ${id}`);
}

export const findSection = (id: SectionId): SettingsSection => SETTINGS_SECTIONS.find((s) => s.id === id)!;

/** The pages of a section that this device can show. */
export function visiblePages(section: SettingsSection, ctx: SettingsContext): SettingsPage[] {
  return section.pages.filter((p) => !p.needs || ctx[p.needs]);
}

/** The sections with something to show here. */
export function visibleSections(ctx: SettingsContext): SettingsSection[] {
  return SETTINGS_SECTIONS.filter((s) => visiblePages(s, ctx).length > 0);
}

/**
 * "Settings → App & display → Units" - how the app's own text points at a
 * page. A section with a single page is named once.
 */
export function settingsPath(id: PageId): string {
  const { section, page } = findPage(id);
  return section.pages.length === 1 ? `Settings → ${section.label}` : `Settings → ${section.label} → ${page.label}`;
}

// --- Search ----------------------------------------------------------------

/** A setting (or a group of them) people look for by name; `page` is where it lives. */
interface SearchEntry {
  label: string;
  page: PageId;
  /** Other words for it. */
  words?: string;
  /** Needs the capability of the same name in the context, as the setting itself is hidden without it. */
  needs?: keyof SettingsContext;
}

const SEARCH_ENTRIES: SearchEntry[] = [
  { label: "Theme", page: "general", words: "dark light contrast colours" },
  { label: "Text size", page: "general", words: "font large small" },
  { label: "Navigation: automatic, side drawer or bottom bar", page: "general", words: "menu rail tabs icons labels hamburger phone tablet" },
  { label: "Raised cards or flat panels", page: "general", words: "shadow cards panels flat sections look soft" },
  { label: "Help buttons", page: "general", words: "question mark explain" },
  { label: "Motion", page: "general", words: "animations reduced" },
  { label: "Weight, temperature and grade units", page: "units", words: "kg lb celsius fahrenheit font v-scale" },
  { label: "Home cards and order", page: "home", words: "sections reorder hide simple" },
  { label: "Catch up a missed session", page: "live", words: "start past missed late nachholen yesterday" },
  { label: "Daily habits", page: "habits", words: "creatine supplements protein water vitamins tracker checklist routine" },
  { label: "Bodyweight goal", page: "bodyGoals", words: "gain lose bulk cut weight rate target hypertrophy" },
  { label: "Habit targets per phase", page: "bodyGoals", words: "protein water goal phase override" },
  { label: "Meal plans", page: "mealPlans", words: "food diet nutrition breakfast lunch dinner eating" },
  { label: "Weekly targets", page: "targets", words: "sessions load finger days split category share goal aim" },
  { label: "Quick log (+) actions", page: "home", words: "pain bodyweight send benchmark test result" },
  { label: "Recent activity and test list lengths", page: "home" },
  { label: "Week grid: soft tiles or numbered", page: "planCalendar", words: "weeks view dots rounded numbers clear outline contrast" },
  { label: "Week as a list", page: "planCalendar", words: "calendar week view columns agenda phone narrow" },
  { label: "Phase strip in the calendar", page: "planCalendar", words: "phase names month year lines" },
  { label: "When a new day starts", page: "planCalendar", words: "midnight night hour after midnight today" },
  { label: "Ask what to skip in a circuit", page: "live", words: "skip circuit exercise question" },
  { label: "Analytics cards", page: "history", words: "reorder hide charts" },
  { label: "Recovery chart", page: "history", words: "hrv sleep resting heart rate lanes" },
  { label: "Sends by grade chart", page: "history", words: "counts" },
  { label: "Added exercises count as", page: "live", words: "extra planned mid-session adherence" },
  { label: "Keep screen on during a session", page: "live", words: "wake lock awake", needs: "wakeLock" },
  { label: "Session notification", page: "live", words: "pause resume clock", needs: "native" },
  { label: "Haptic feedback", page: "live", words: "vibration buzz" },
  { label: "3-2-1 countdown", page: "timer", words: "beeps ticks" },
  { label: "Get-ready time and default rest between sets", page: "timer", words: "lead in countdown rest sets single exercise hang" },
  { label: "15 second warning", page: "timer", words: "heads-up rest" },
  { label: "Timer in the background", page: "timer", words: "notification locked screen alarms", needs: "native" },
  { label: "Keep screen on while a timer runs", page: "timer", needs: "wakeLock" },
  { label: "How much the timer speaks up", page: "sounds", words: "quiet silent loudness audio level podcast audiobook music duck pause mute announcements" },
  { label: "Audible beep", page: "sounds", words: "sound on off mute" },
  { label: "Open the next exercise's timer", page: "timer", words: "live session after logging" },
  { label: "Beep sound style", page: "sounds", words: "classic soft sharp chime tone" },
  { label: "Cue volume", page: "sounds", words: "loud quiet media volume" },
  { label: "Vibrate with the timer cues", page: "sounds" },
  { label: "Speak the exercises", page: "sounds", words: "voice tts announce text to speech next up" },
  { label: "Speech engine, voice, speed and pitch", page: "sounds", words: "tts language" },
  { label: "Readiness score", page: "model", words: "acwr fatigue zones thresholds" },
  { label: "Fatigue recovery and rest-day alert", page: "model", words: "decay soften" },
  { label: "Pain check-ins", page: "pain", words: "still there gone better worse" },
  { label: "Pain reminder notification", page: "pain", words: "reminders" },
  { label: "Places: home, crags and gyms", page: "weather", words: "location where gym crag price opening hours coordinates rename weather" },
  { label: "Ideal temperature and rain", page: "weather", words: "friction trips outdoor" },
  { label: "Allow notifications", page: "reminders", words: "permission" },
  { label: "Daily metrics reminder", page: "reminders", words: "bodyweight sleep" },
  { label: "Plan B reminder", page: "reminders", words: "uncertain days" },
  { label: "Retest nudge", page: "reminders", words: "benchmark test weeks" },
  { label: "Backup reminder", page: "reminders", words: "days" },
  { label: "About me and standing goal", page: "coach", words: "memory ai height injuries" },
  { label: "What the AI sees", page: "aiSharing", words: "sharing privacy prompt history weeks watch detail pace splits heart rate zones vo2max sleep stages training readiness tokens" },
  { label: "Direct AI connection", page: "aiDirect", words: "api key claude openai chatgpt gemini gpt cost price tokens billing" },
  { label: "Google Drive sync", page: "sync", words: "devices conflict" },
  { label: "Backup and restore", page: "sync", words: "export import file json" },
  { label: "Export or import settings", page: "sync", words: "transfer file" },
  { label: "Start over", page: "sync", words: "erase delete reset wipe" },
  { label: "Import activities", page: "activityImport", words: "strava garmin fit gpx tcx zip csv export runs rides walks hikes gps route map" },
  { label: "Health Connect import", page: "healthConnect", words: "garmin watch rhr sleep weight" },
  { label: "Sessions in your calendar", page: "deviceCalendar", words: "google samsung calendar write sync export events training" },
  { label: "Phone calendar events", page: "deviceCalendar", words: "google samsung calendar appointments busy plan around" },
  { label: "Calendar file", page: "exports", words: "ics google calendar" },
  { label: "Printable plan PDF", page: "exports" },
  { label: "Test fields and presets", page: "benchmarks", words: "benchmark max hang edge reps weight time condition result test" },
  { label: "Value types", page: "values", words: "custom units measure weight reps time" },
  { label: "Home-screen widgets", page: "widgets" },
  { label: "App updates and build", page: "about", words: "version check now" },
  { label: "Take the tour", page: "about", words: "help install iphone" },
  { label: "Feedback and bug reports", page: "about", words: "contact bug report log errors" },
  { label: "Log", page: "about", words: "log error warning errors warnings console data log history of changes saves storage missing session lost data safety backup audit trail debug" },
  { label: "Privacy policy", page: "about", words: "safety medical" },
];

export interface SearchHit {
  /** What matched: a setting, or a page by its own name. */
  label: string;
  page: PageId;
}

const SEARCH_PAGE_LABELS = new Set(SETTINGS_SECTIONS.flatMap((s) => s.pages.map((p) => p.label)));

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]+/g, " ");

/**
 * Settings and pages whose name, hint or alternative words contain every
 * word typed. Pages this device can't show are left out. Names first.
 */
export function searchSettings(query: string, ctx: SettingsContext): SearchHit[] {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const shown = new Set(visibleSections(ctx).flatMap((s) => visiblePages(s, ctx).map((p) => p.id)));
  const hits: { hit: SearchHit; score: number }[] = [];
  const consider = (label: string, page: PageId, haystack: string, isPage: boolean, needs?: keyof SettingsContext) => {
    if (!shown.has(page)) return;
    if (needs && ctx[needs] === false) return;
    const text = norm(`${label} ${haystack}`);
    if (!words.every((w) => text.includes(w))) return;
    const inLabel = words.every((w) => norm(label).includes(w));
    hits.push({ hit: { label, page }, score: (inLabel ? 0 : 2) + (isPage ? 1 : 0) });
  };
  for (const section of SETTINGS_SECTIONS) {
    for (const page of section.pages) consider(page.label, page.id, `${page.hint} ${section.label}`, true);
  }
  for (const e of SEARCH_ENTRIES) consider(e.label, e.page, `${e.words ?? ""} ${findPage(e.page).page.label}`, false, e.needs);
  // A page whose only match is its hint adds nothing when a setting on it already matched.
  const settingPages = new Set(hits.filter((h) => h.score < 3 && !SEARCH_PAGE_LABELS.has(h.hit.label)).map((h) => h.hit.page));
  for (let i = hits.length - 1; i >= 0; i--) {
    const h = hits[i];
    if (SEARCH_PAGE_LABELS.has(h.hit.label) && h.score >= 3 && settingPages.has(h.hit.page)) hits.splice(i, 1);
  }
  hits.sort((a, b) => a.score - b.score);
  const seen = new Set<string>();
  return hits.map((h) => h.hit).filter((h) => (seen.has(`${h.page}:${h.label}`) ? false : (seen.add(`${h.page}:${h.label}`), true))).slice(0, 12);
}
