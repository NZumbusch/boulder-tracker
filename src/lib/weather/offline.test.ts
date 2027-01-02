import { describe, expect, it } from "vitest";
import { cragsView, isOffline } from "./offline";

const off = { snapshot: null, unavailable: true };
const ok = { snapshot: {}, unavailable: false };
const stale = { snapshot: {}, unavailable: true };
const loading = { snapshot: null, unavailable: false };

describe("weather offline on Home (2.12)", () => {
  it("is offline only with nothing to show and a failed fetch", () => {
    expect(isOffline(off)).toBe(true);
    expect(isOffline(stale)).toBe(false);
    expect(isOffline(loading)).toBe(false);
    expect(isOffline(undefined)).toBe(false);
  });
  it("says it once: the crags hide when the Weather card already says it", () => {
    expect(cragsView([off, off, off], off, true)).toBe("hidden");
  });
  it("one line for the crags when the Weather card doesn't say it", () => {
    expect(cragsView([off, off], off, false)).toBe("line");
    expect(cragsView([off, off], ok, true)).toBe("line");
  });
  it("keeps the rows while any crag has something to show", () => {
    expect(cragsView([off, ok], off, true)).toBe("rows");
    expect(cragsView([off, loading], off, true)).toBe("rows");
    expect(cragsView([], off, true)).toBe("rows");
  });
});
