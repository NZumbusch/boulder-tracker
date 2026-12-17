import { afterEach, describe, expect, it, vi } from "vitest";
import { fitLine } from "./fitLine";

afterEach(() => vi.unstubAllGlobals());

describe("fitLine", () => {
  it("steps up until the text fits, and stops at the last level", () => {
    class Observer { observe() {} disconnect() {} }
    vi.stubGlobal("ResizeObserver", Observer);
    vi.stubGlobal("MutationObserver", Observer);
    // Fits from level 2 on: each level hides 40px.
    const node = { dataset: {} as Record<string, string>, clientWidth: 100, get scrollWidth() { return 180 - Number(this.dataset.fit) * 40; } };
    const a = fitLine(node as unknown as HTMLElement, 3);
    expect(node.dataset.fit).toBe("2");
    a.update(1);
    expect(node.dataset.fit).toBe("1");
    node.clientWidth = 500;
    a.update(3);
    expect(node.dataset.fit).toBe("0");
    a.destroy();
  });
});
