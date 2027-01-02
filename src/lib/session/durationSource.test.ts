import { describe, expect, it } from "vitest";
import { durationNote, durationReset, durationSource } from "./durationSource";

describe("durationSource: 'on the clock' only when a clock ran (2.9)", () => {
  it("is the clock when a live session recorded stretches", () => {
    expect(durationSource({ segments: [{ kind: "exercise", start: "2027-01-02T10:00:00Z", end: "2027-01-02T10:30:00Z" } as never], actualDuration: 30 })).toBe("clock");
  });
  it("is a saved time when the session has one but no recorded stretches", () => {
    expect(durationSource({ actualDuration: 75 })).toBe("saved");
    expect(durationSource({ segments: [], actualDuration: 75 })).toBe("saved");
  });
  it("is an estimate otherwise", () => {
    expect(durationSource({})).toBe("estimate");
    expect(durationSource({ actualDuration: 0 })).toBe("estimate");
  });
  it("words each", () => {
    expect(durationNote("clock", 65)).toBe("1h 5m on the clock");
    expect(durationNote("estimate", 90)).toBe("1h 30m estimated");
    expect(durationReset("clock", 65)).toBe("clock said 1h 5m — reset");
    expect(durationReset("saved", 45)).toBe("was 45m — reset");
    expect(durationReset("estimate", 45)).toBe("estimate was 45m — reset");
  });
});
