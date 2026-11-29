import { describe, it, expect } from "vitest";
import { isMiniWindow } from "./miniWindow.svelte";

describe("isMiniWindow", () => {
  it("a phone, a tablet and a phone on its side get the full view", () => {
    expect(isMiniWindow(412, 915)).toBe(false);
    expect(isMiniWindow(820, 1180)).toBe(false);
    expect(isMiniWindow(850, 390)).toBe(false);
    expect(isMiniWindow(740, 360)).toBe(false);
  });
  it("a split-screen half in portrait keeps the full view", () => {
    expect(isMiniWindow(412, 430)).toBe(false);
  });
  it("a pop-up window and a landscape split half are mini", () => {
    expect(isMiniWindow(387, 247)).toBe(true);
    expect(isMiniWindow(420, 390)).toBe(true);
    expect(isMiniWindow(600, 380)).toBe(true);
  });
  it("a watch-sized or very narrow window is mini", () => {
    expect(isMiniWindow(200, 200)).toBe(true);
    expect(isMiniWindow(180, 220)).toBe(true);
    expect(isMiniWindow(280, 800)).toBe(true);
  });
  it("a window not laid out yet is not", () => {
    expect(isMiniWindow(0, 0)).toBe(false);
  });
});

describe("the mini: CSS variant", () => {
  it("uses the same limits as isMiniWindow", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const { MINI_MAX_HEIGHT, MINI_MAX_WIDTH, MINI_ANY_SIDE } = await import("./miniWindow.svelte");
    const css = readFileSync(resolve(__dirname, "../../app.css"), "utf8");
    const line = css.split("\n").find((l) => l.startsWith("@custom-variant mini "));
    expect(line).toBe(
      `@custom-variant mini (@media (max-height: ${MINI_MAX_HEIGHT - 1}px) and (max-width: ${MINI_MAX_WIDTH - 1}px), (max-width: ${MINI_ANY_SIDE - 1}px), (max-height: ${MINI_ANY_SIDE - 1}px));`,
    );
  });
});
