import type { PhaseDef } from "../types";

/**
 * The colours of the phases: eight that keep clear of the status colours (green = done, blue = to do, red = missed,
 * amber = caution, gold = a goal), so a phase never looks like a verdict. Analytics categories have their own list
 * (`settings/colorChoices.ts`), as sessions and statuses do.
 *
 * A phase still stores a Tailwind class from before the palette; what is shown is worked out when it is read, here
 * and nowhere else. Each palette colour has one stored class that always means it (`stored`) - what the picker and
 * the AI write, and what an app from before the palette can still draw. Stage 7 of the overhaul stores the keys.
 */
export type PhaseColorKey = "teal" | "fuchsia" | "brown" | "violet" | "sky" | "pink" | "slate" | "indigo";

export interface PhaseColor {
  key: PhaseColorKey;
  name: string;
  /** The class drawn; written out so Tailwind finds it. Its value is `--color-phase-*` in app.css. */
  className: string;
  stored: string;
  /** For the PDF; the same as in app.css. */
  hex: string;
}

export const PHASE_PALETTE: readonly PhaseColor[] = [
  { key: "teal", name: "Teal", className: "bg-phase-teal", stored: "bg-success-hover", hex: "#0f766e" },
  { key: "fuchsia", name: "Fuchsia", className: "bg-phase-fuchsia", stored: "bg-rose-500", hex: "#c026d3" },
  { key: "brown", name: "Brown", className: "bg-phase-brown", stored: "bg-amber-500", hex: "#92603a" },
  { key: "violet", name: "Violet", className: "bg-phase-violet", stored: "bg-tertiary-hover", hex: "#7c3aed" },
  { key: "sky", name: "Sky blue", className: "bg-phase-sky", stored: "bg-sky-500", hex: "#0ea5e9" },
  { key: "pink", name: "Pink", className: "bg-phase-pink", stored: "bg-cyan-500", hex: "#db6fa8" },
  { key: "slate", name: "Slate", className: "bg-phase-slate", stored: "bg-zinc-500", hex: "#64748b" },
  { key: "indigo", name: "Indigo", className: "bg-phase-indigo", stored: "bg-indigo-500", hex: "#4338ca" },
];

const byKey = new Map(PHASE_PALETTE.map((c) => [c.key, c]));
const byStored = new Map(PHASE_PALETTE.map((c) => [c.stored, c.key]));

/** The nearest palette colour for the other classes a phase can have stored, by the colour's family. */
const FAMILY: Record<string, PhaseColorKey> = {
  success: "teal", emerald: "teal", green: "teal", teal: "teal", lime: "teal",
  rose: "fuchsia", red: "fuchsia", danger: "fuchsia", fuchsia: "fuchsia",
  amber: "brown", warning: "brown", orange: "brown", yellow: "brown",
  tertiary: "violet", purple: "violet", violet: "violet",
  sky: "sky", blue: "sky", primary: "sky",
  cyan: "pink", pink: "pink",
  indigo: "indigo",
};

export const phaseColor = (key: PhaseColorKey): PhaseColor => byKey.get(key)!;

/** The palette colour a stored class means by itself; an unknown one is slate. */
export function phaseColorKey(stored: string): PhaseColorKey {
  return byStored.get(stored) ?? FAMILY[/^bg-(?:status-)?([a-z]+)/.exec(stored)?.[1] ?? ""] ?? "slate";
}

/** The class to draw for a phase row's own stored colour; undefined when it has none. */
export function ownPhaseColor(stored: string | undefined): string | undefined {
  return stored ? phaseColor(phaseColorKey(stored)).className : undefined;
}

/**
 * The colour of each phase that has one. The thirteen old colours become eight, so two that looked different can want
 * the same one (green and lime): the class that always means it keeps it, and the other takes a free one while there
 * is one. Phases stored with the same class share a colour, as before.
 */
export function phaseColorKeys(phases: readonly PhaseDef[]): Map<string, PhaseColorKey> {
  const ordered = phases.filter((p) => p.color).sort((a, b) => Number(!!a.archived) - Number(!!b.archived) || (a.order ?? 0) - (b.order ?? 0));
  const ofClass = new Map<string, PhaseColorKey>();
  const taken = new Set<PhaseColorKey>();
  const give = (stored: string, key: PhaseColorKey) => {
    ofClass.set(stored, key);
    taken.add(key);
  };
  for (const { color } of ordered) if (byStored.has(color!)) give(color!, byStored.get(color!)!);
  const rest = ordered.map((p) => p.color!).filter((c) => !byStored.has(c));
  for (const stored of rest) if (!ofClass.has(stored) && !taken.has(phaseColorKey(stored))) give(stored, phaseColorKey(stored));
  for (const stored of rest) {
    if (!ofClass.has(stored)) give(stored, PHASE_PALETTE.find((c) => !taken.has(c.key))?.key ?? phaseColorKey(stored));
  }
  return new Map(ordered.map((p) => [p.id, ofClass.get(p.color!)!]));
}

/** The phases with the class to draw as their colour. For showing only - never save these. */
export function withPhaseColors(phases: readonly PhaseDef[]): PhaseDef[] {
  const keys = phaseColorKeys(phases);
  return phases.map((p) => (keys.has(p.id) ? { ...p, color: phaseColor(keys.get(p.id)!).className } : p));
}

/** What a new phase gets, as the class to store: the first colour no phase in use has, else the first. */
export function nextPhaseColor(phases: readonly PhaseDef[]): string {
  const used = new Set(phaseColorKeys(phases.filter((p) => !p.archived)).values());
  return (PHASE_PALETTE.find((c) => !used.has(c.key)) ?? PHASE_PALETTE[0]).stored;
}

/** The hex of a drawn class (`withPhaseColors`), for the PDF. */
export function phaseHexOf(className: string | undefined): string | undefined {
  return PHASE_PALETTE.find((c) => c.className === className)?.hex;
}
