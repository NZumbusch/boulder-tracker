import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import type { PhaseDef } from "../types";
import { DEFAULT_PHASE_DEFS } from "../constants";
import { COLOR_CHOICES } from "../../components/settings/colorChoices";
import { nextPhaseColor, ownPhaseColor, PHASE_PALETTE, phaseColorKey, phaseColorKeys, phaseHexOf, withPhaseColors } from "./phaseColors";

const phase = (id: string, color?: string, over: Partial<PhaseDef> = {}): PhaseDef => ({ id, name: id, color, ...over }) as PhaseDef;
const keysOf = (...colors: string[]) => [...phaseColorKeys(colors.map((c, i) => phase(String(i), c, { order: i }))).values()];

describe("phase colours", () => {
  it("the phases the app comes with each get a colour of their own", () => {
    const keys = phaseColorKeys(DEFAULT_PHASE_DEFS);
    expect(DEFAULT_PHASE_DEFS.map((p) => keys.get(p.id))).toEqual(["teal", "fuchsia", "brown", "violet", "sky", "pink", "slate"]);
  });

  it("every colour a phase could be given before has one; a class nobody knows is slate", () => {
    for (const c of COLOR_CHOICES) expect(PHASE_PALETTE.map((p) => p.key)).toContain(phaseColorKey(c.value));
    expect(phaseColorKey("bg-lime-500")).toBe("teal");
    expect(phaseColorKey("bg-whatever")).toBe("slate");
  });

  it("what the picker stores always means that colour, whatever the other phases have", () => {
    for (const c of PHASE_PALETTE) {
      expect(phaseColorKey(c.stored)).toBe(c.key);
      expect(keysOf("bg-lime-500", "bg-warning", "bg-pink-500", c.stored).at(-1)).toBe(c.key);
    }
  });

  it("two that differed stay different while there is a free colour; the same class stays the same", () => {
    expect(keysOf("bg-lime-500", "bg-success-hover")).toEqual(["fuchsia", "teal"]);
    expect(new Set(keysOf("bg-success-hover", "bg-teal-500", "bg-lime-500", "bg-amber-500", "bg-warning", "bg-cyan-500", "bg-pink-500", "bg-zinc-500")).size).toBe(8);
    expect(keysOf("bg-lime-500", "bg-lime-500")).toEqual(["teal", "teal"]);
  });

  it("with more colours than the palette has, the rest go by their hue", () => {
    const keys = keysOf(...PHASE_PALETTE.map((c) => c.stored), "bg-pink-500");
    expect(keys.at(-1)).toBe("pink");
  });

  it("showing leaves the phases themselves alone, and a phase with no colour without one", () => {
    const list = [phase("a", "bg-rose-500"), phase("b")];
    expect(withPhaseColors(list).map((p) => p.color)).toEqual(["bg-phase-fuchsia", undefined]);
    expect(list[0].color).toBe("bg-rose-500");
    expect(ownPhaseColor("bg-red-500")).toBe("bg-phase-fuchsia");
    expect(ownPhaseColor(undefined)).toBeUndefined();
  });

  it("a new phase gets the first colour not in use", () => {
    expect(nextPhaseColor([])).toBe("bg-success-hover");
    expect(nextPhaseColor(DEFAULT_PHASE_DEFS)).toBe("bg-indigo-500");
    expect(nextPhaseColor([phase("a", "bg-success-hover", { archived: true })])).toBe("bg-success-hover");
  });

  it("the PDF's colours are the screen's", () => {
    const css = readFileSync("src/app.css", "utf8");
    for (const c of PHASE_PALETTE) {
      expect(css).toContain(`--color-${c.className.slice(3)}: var(--theme-${c.className.slice(3)});`);
      expect(css).toContain(`--theme-${c.className.slice(3)}: ${c.hex};`);
      expect(phaseHexOf(c.className)).toBe(c.hex);
    }
  });
});
