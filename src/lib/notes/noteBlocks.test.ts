import { describe, expect, it } from "vitest";
import { noteBlocks, spansOf } from "./noteBlocks";

describe("noteBlocks", () => {
  it("splits paragraphs on blank lines and keeps line breaks inside one", () => {
    expect(noteBlocks("One\ntwo\n\n\nThree")).toEqual([
      { kind: "p", spans: [{ text: "One\ntwo" }] },
      { kind: "p", spans: [{ text: "Three" }] },
    ]);
  });

  it("reads bullets, numbered items and headings", () => {
    expect(noteBlocks("# Focus\n- power\n* volume\n• rest\n1. Monday\n2) Thursday\nAfter")).toEqual([
      { kind: "h", spans: [{ text: "Focus" }] },
      { kind: "ul", items: [[{ text: "power" }], [{ text: "volume" }], [{ text: "rest" }]] },
      { kind: "ol", items: [[{ text: "Monday" }], [{ text: "Thursday" }]] },
      { kind: "p", spans: [{ text: "After" }] },
    ]);
  });

  it("joins an indented line to the list item above it", () => {
    expect(noteBlocks("- first\n  goes on")).toEqual([{ kind: "ul", items: [[{ text: "first" }, { text: " " }, { text: "goes on" }]] }]);
  });

  it("does not take a hyphenated word or a negative number for a bullet", () => {
    expect(noteBlocks("-5 kg this week\nwell-rested")[0].kind).toBe("p");
  });

  it("keeps an AI line as plain text", () => {
    expect(noteBlocks("AI: deload next week")).toEqual([{ kind: "p", spans: [{ text: "AI: deload next week" }] }]);
  });

  it("is empty for blank text", () => {
    expect(noteBlocks("  \n\n ")).toEqual([]);
  });
});

describe("spansOf", () => {
  it("marks **bold** and leaves an unpaired marker as typed", () => {
    expect(spansOf("a **b** c **d")).toEqual([{ text: "a " }, { text: "b", bold: true }, { text: " c **d" }]);
  });
});
