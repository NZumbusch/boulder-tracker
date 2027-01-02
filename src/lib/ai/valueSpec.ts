import type { ExerciseValues, ValueDef } from "../types";
import { REP_LABELS } from "../exercise/repLabel";
import { BOULDER_KINDS, BOULDER_KIND_HINT } from "../exercise/boulderKind";

/**
 * The single source of truth for what every `ExerciseValues` field means:
 * its JSON type, its unit, and - crucially - its allowed values when the
 * TypeScript type is a union of string literals.
 *
 * Both the AI prompt and the validator used to be weaker than the real type in
 * `types.ts`: `values` was described to the model as a bare list of field
 * names, and validated as just "number" | "string" | "string[]". That let two
 * kinds of failure through:
 *
 *  1. Loud ones - a string where the type is `string[]` (`"mobilityType":
 *     "Shoulders and Wrists"`) or prose where it is `number` (`"cadence":
 *     "Continuous, 1 problem every 3-4 min"`). Dozens of these in one plan
 *     rejected the entire import.
 *  2. Silent ones - a string that is not a legal value (`"boardType":
 *     "Kilter"`, `"campusType": "Max Ladders"`, a climbing grade for
 *     `"routeDifficulty"`, which is Easy/Moderate/Hard), or a wrong key
 *     (`"restTime"` instead of `timeBetweenSets`, silently ignored). These
 *     passed and stored values the app can never render.
 *
 * The second kind is the dangerous one: an import that "succeeds" and writes
 * garbage is worse than one that fails. Both have one cause - the model was
 * never told the rules - so the prompt text and the validator are derived from
 * this one table and cannot drift.
 */

export type ValueFieldType = "number" | "string" | "string[]";

export interface ValueFieldSpec {
  type: ValueFieldType;
  /** Allowed values, when the underlying TS type is a string-literal union. */
  enum?: readonly string[];
  /** Unit or range, rendered into the prompt so the model picks sane numbers. */
  unit?: string;
  /** One-line meaning, rendered into the prompt. */
  description: string;
}

// Canonical option lists. These were previously hardcoded inside
// ExerciseForm.svelte's `<script>` block; they now live here so the form's
// dropdowns, the AI prompt and the AI validator are provably the same list.
export const BOULDER_GRADES = [
  "5A", "5B", "5C", "6A", "6A+", "6B", "6B+", "6C", "6C+",
  "7A", "7A+", "7B", "7B+", "7C", "7C+", "8A", "8A+", "8B", "8B+", "8C",
] as const;

export const ROUTE_GRADES = [
  "5a", "5b", "5c", "6a", "6a+", "6b", "6b+", "6c", "6c+",
  "7a", "7a+", "7b", "7b+", "7c", "7c+", "8a", "8a+", "8b", "8b+", "8c", "8c+",
  "9a", "9a+", "9b", "9b+", "9c",
] as const;

export const CLIMBING_STYLES = ["Slab", "Coordination", "Power", "Board"] as const;
export const BOARD_TYPES = ["Kilterboard", "Moonboard", "Tension Board", "Spraywall"] as const;
export const BOARD_ANGLES = [20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70] as const;
export const HOLD_TYPES = ["Crimp", "Half Crimp", "Full Crimp", "Open Hand", "Sloper", "Pocket"] as const;
export const CAMPUS_TYPES = ["Jumps", "One Arm Ladders"] as const;
export const MOBILITY_TYPES = ["Hamstrings", "Shoulders", "Hips", "Spine", "Ankles", "Wrists"] as const;
export const LEAD_STYLES = ["Onsight", "Flash", "Redpoint", "Projecting"] as const;
export const ROUTE_DIFFICULTIES = ["Easy", "Moderate", "Hard"] as const;

/** The built-in fields. `custom` (the athlete's own value types) is described per athlete - see `customValuesReference`. */
export type BuiltInValueField = Exclude<keyof ExerciseValues, "custom" | "setDetails">;

export const EXERCISE_VALUE_SPEC: Record<BuiltInValueField, ValueFieldSpec> = {
  notes: { type: "string", description: "Free text. The ONLY field that accepts prose - coaching cues, session intent, anything qualitative." },
  duration: { type: "number", unit: "minutes", description: "Total working time for this exercise." },
  plannedLoad: { type: "number", unit: "1-10", description: "Intended stress of this exercise." },

  minGrade: { type: "string", enum: BOULDER_GRADES, description: "Easiest grade in the working range." },
  maxGrade: { type: "string", enum: BOULDER_GRADES, description: "Hardest grade in the working range." },
  cadence: { type: "number", unit: "minutes per boulder", description: "Pacing as a NUMBER, e.g. 3 means one problem every 3 minutes. With `duration` (and no reps or timeOn) the app runs it as a pacer: a cue every cadence minutes. Describe pacing in words in `notes`, never here." },
  climbingStyle: { type: "string[]", enum: CLIMBING_STYLES, description: "Wall/movement emphasis. Anything outside this list (e.g. steepness, 'Mixed', 'Performance') belongs in `notes`." },
  boulderKind: { type: "string", enum: BOULDER_KINDS, description: `How hard the bouldering is meant to be (with climbingStyle): ${BOULDER_KINDS.map((k) => `"${k}" = ${BOULDER_KIND_HINT[k]}`).join("; ")}. How hard climbers climb, more than how much, goes with finger overuse injuries.` },
  boardType: { type: "string", enum: BOARD_TYPES, description: 'Systematic board. Note the exact spelling "Kilterboard", not "Kilter".' },
  boardAngle: { type: "number", unit: `degrees, one of ${BOARD_ANGLES.join("/")}`, description: "Board overhang angle." },

  leadStyle: { type: "string[]", enum: LEAD_STYLES, description: "Rope-climbing attempt style." },

  sets: { type: "number", description: "Number of sets." },
  reps: { type: "number", description: "Repetitions per set." },
  movesPerRoute: { type: "number", description: "Moves in each circuit/route." },

  holdType: { type: "string", enum: HOLD_TYPES, description: "Grip position used." },
  timeOn: { type: "number", unit: "seconds", description: "Time under tension per rep." },
  timeOff: { type: "number", unit: "seconds", description: "Rest between reps inside a set." },
  leadIn: { type: "number", unit: "seconds", description: "Get-ready seconds the timer counts in before this exercise starts (default 10; give it only to change that, e.g. 20 for a hard hang)." },
  repLabel: { type: "string", enum: REP_LABELS, description: 'What each rep is, for the timer\'s wording. For a hold done per side give "Side" with "reps": 2 (the timer then reads "Side 1/2" and "Switch"); "Arm"/"Leg" likewise. Leave out for ordinary reps.' },
  timeBetweenSets: { type: "number", unit: "seconds", description: 'Rest between sets. There is NO "restTime" field - this is it.' },
  restAfter: { type: "number", unit: "seconds", description: "Only for an exercise inside a circuit: rest after this exercise instead of the circuit's own switch time (0 = go straight on)." },
  weight: { type: "number", unit: "kg", description: "Added weight (not bodyweight)." },
  holdSize: { type: "number", unit: "mm", description: "Edge depth." },
  distance: { type: "number", unit: "km", description: "Distance covered, for cardio." },

  campusType: { type: "string", enum: CAMPUS_TYPES, description: "Campus protocol. Only these two exist; describe any other protocol in `notes`." },

  difficulty: { type: "number", unit: "1-10", description: "Perceived exertion / RPE." },
  routeDifficulty: { type: "string", enum: ROUTE_DIFFICULTIES, description: "Relative difficulty band. NOT a climbing grade - grades go in minGrade/maxGrade." },
  bodyweightPercent: { type: "number", unit: "%", description: "Load as a percentage of bodyweight (100 = bodyweight)." },
  maxWeightPercent: { type: "number", unit: "%", description: "Load as a percentage of 1RM." },

  mobilityType: { type: "string[]", enum: MOBILITY_TYPES, description: "Body areas mobilised. Split compound answers, e.g. \"Shoulders and Wrists\" is [\"Shoulders\", \"Wrists\"]." },
};

export const EXERCISE_VALUE_FIELD_NAMES = Object.keys(EXERCISE_VALUE_SPEC) as BuiltInValueField[];

/**
 * Wrong-but-obvious field names, mapped to the real one.
 *
 * `restTime` is the motivating case and is not the model's fault: it's the
 * name used by `ParameterBlock`/`PARAMETER_LABELS` for the same concept, so
 * it reads as correct, and every occurrence in the user's pasted 15-week
 * plan was silently discarded by the old importer. Keys are compared
 * lowercased with non-alphanumerics stripped, so "rest_time"/"Rest Time"
 * all land here too.
 */
export const VALUE_FIELD_ALIASES: Record<string, keyof ExerciseValues> = {
  resttime: "timeBetweenSets",
  rest: "timeBetweenSets",
  restbetweensets: "timeBetweenSets",
  restseconds: "timeBetweenSets",
  timebetweenreps: "timeOff",
  hangtime: "timeOn",
  worktime: "timeOn",
  load: "plannedLoad",
  rpe: "difficulty",
  intensity: "difficulty",
  addedweight: "weight",
  edgesize: "holdSize",
  gripttype: "holdType",
  griptype: "holdType",
  angle: "boardAngle",
  board: "boardType",
  style: "climbingStyle",
  kind: "boulderKind",
  minutes: "duration",
  note: "notes",
  comment: "notes",
  comments: "notes",
};

/** Lookup key for alias/canonical matching: lowercase, alphanumerics only. */
export function normalizeFieldKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, "");
}

const CANONICAL_BY_NORMALIZED_KEY = new Map<string, keyof ExerciseValues>(
  EXERCISE_VALUE_FIELD_NAMES.map((name) => [normalizeFieldKey(name), name]),
);

/**
 * Resolves a key the AI used to a real `ExerciseValues` field: exact match
 * first, then case/punctuation-insensitive, then the alias table. Returns
 * null for a key that genuinely isn't one of ours (still ignored, as
 * before - an unknown key can't corrupt anything).
 */
export function resolveValueFieldName(key: string): keyof ExerciseValues | null {
  if (Object.prototype.hasOwnProperty.call(EXERCISE_VALUE_SPEC, key)) {
    return key as keyof ExerciseValues;
  }
  const normalized = normalizeFieldKey(key);
  return CANONICAL_BY_NORMALIZED_KEY.get(normalized) ?? VALUE_FIELD_ALIASES[normalized] ?? null;
}

/**
 * Matches one free-text token against an enum's allowed values, in
 * decreasing order of confidence. Deliberately stops short of fuzzy
 * matching: a token that doesn't clearly correspond to a legal value is
 * reported as unmatched and preserved in `notes` rather than guessed at.
 *
 * The prefix rule is what turns the model's "Kilter" into "Kilterboard" and
 * "Tension" into "Tension Board". It intentionally does NOT match "Ladders"
 * to "One Arm Ladders" - a generic campus ladder is not a one-arm ladder,
 * and silently upgrading it would invent training the user never planned.
 */
export function matchEnumValue(token: string, allowed: readonly string[]): string | null {
  const trimmed = token.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();

  const exact = allowed.find((v) => v.toLowerCase() === lower);
  if (exact) return exact;

  const squashed = normalizeFieldKey(trimmed);
  const bySquash = allowed.find((v) => normalizeFieldKey(v) === squashed);
  if (bySquash) return bySquash;

  const byPrefix = allowed.filter((v) => v.toLowerCase().startsWith(lower));
  if (byPrefix.length === 1) return byPrefix[0];

  return null;
}

/** Splits a compound answer ("Shoulders and Wrists", "Slab, Power") into tokens. */
export function splitCompoundValue(raw: string): string[] {
  return raw
    .split(/\s*(?:,|\/|\+|&|\band\b)\s*/i)
    .map((t) => t.trim())
    .filter(Boolean);
}

/** The `values` field reference embedded in every AI prompt. */
export function renderValueFieldReference(): string {
  const lines = EXERCISE_VALUE_FIELD_NAMES.map((name) => {
    const spec = EXERCISE_VALUE_SPEC[name];
    const parts: string[] = [];
    parts.push(spec.type === "string[]" ? "array of strings" : spec.type);
    if (spec.unit) parts.push(spec.unit);
    let line = `- ${name} (${parts.join(", ")}): ${spec.description}`;
    if (spec.enum) {
      // Two fields on one list (min and max grade) name it once.
      const same = EXERCISE_VALUE_FIELD_NAMES.slice(0, EXERCISE_VALUE_FIELD_NAMES.indexOf(name)).find((n) => EXERCISE_VALUE_SPEC[n].enum === spec.enum);
      line += same ? `\n    Same list as ${same}.` : `\n    Exactly one of: ${spec.enum.map((v) => `"${v}"`).join(", ")}`;
    }
    return line;
  });
  lines.push(`- perSet (array of objects, optional): ONLY when the sets differ - one object per set with just the numbers that differ: "reps", "weight" (kg), "timeOn", "bodyweightPercent", "maxWeightPercent", "boardAngle", "holdSize", "distance". E.g. a pyramid: "perSet": [{"reps": 5, "weight": 60}, {"reps": 3, "weight": 70}, {"reps": 1, "weight": 80}]. Equal sets: the plain fields and no perSet.`);
  return lines.join("\n");
}

/**
 * The athlete's own value types, as prompt text - empty when there are none
 * in use. They go in `values.custom` by id; the matching "v:<id>" is what an
 * exercise lists among its "parameters". Archived ones are left out: nothing
 * new should be written to them.
 */
export function customValuesReference(defs: readonly ValueDef[]): string {
  const live = defs.filter((d) => !d.archived);
  if (!live.length) return "";
  const rows = live.map((d) =>
    d.kind === "choice"
      ? `- "${d.id}" (${d.name}): one of ${(d.options ?? []).map((o) => JSON.stringify(o)).join(" / ")}`
      : `- "${d.id}" (${d.name}): a number${d.unit ? ` in ${d.unit}` : ""}`,
  );
  return `MY OWN VALUE TYPES - besides the fields above, "values" may carry a "custom" object of these, keyed by the id in quotes: "custom": { "${live[0].id}": ${live[0].kind === "choice" ? JSON.stringify((live[0].options ?? [""])[0]) : 42} }. In an exercise's "parameters" list one as "v:<id>" (e.g. "v:${live[0].id}"). They are only recorded - they don't change load.
${rows.join("\n")}`;
}
