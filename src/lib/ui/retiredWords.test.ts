import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { visibleText } from './britishSpelling.test';

/*
 * Words stage 2 of docs/ux-overhaul-plan.md took off the screen, each with the item that retired it. Reads the same
 * visible text as the British spelling test (markup text, labels, prose string literals; not `lib/ai`, not tests,
 * not the release notes, which tell what changed in the old words).
 */
const SRC = resolve(__dirname, '../..');

const RETIRED: { item: string; word: RegExp }[] = [
  { item: '2.1 "Log…" and "Log as text"', word: /\bquick log\b/i },
  { item: '2.2 "Log"', word: /\blog a workout\b/i },
  { item: '2.5 area names', word: /\bsystemic\b|\barms \/ pulling\b/i },
  { item: '2.8 "Record a test"', word: /\b(add|log) a test\b|\badd test\b|\badd a test result\b/i },
  { item: '2.3 "phase"', word: /\btraining blocks?\b|\bblock (manager|review|note)\b|\b(this|the current|the next|a new|new) block\b|\bblocks of weeks\b|\boverlapping blocks\b/i },
];

const SKIP = new Set(['lib/releaseNotes.ts']);

/** Old words that are kept on purpose: search words (a person may still type them) and stored data. */
const ALLOWED: Record<string, string[]> = {
  'lib/settings/tree.ts': ['quick log pain bodyweight'],
  // Code inside a template literal: the stored key of the whole-body rating.
  'lib/analytics/readiness.ts': ['axis === "systemic"'],
  // Old migration steps: a default name written into old data, a step's description and an error message.
  'lib/storage/migrations.ts': ['Training Block', 'Training blocks become ranges', 'training block ${b.id}'],
};

function files(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...files(path));
    else if (/\.(svelte|ts)$/.test(name) && !/\.test\.ts$/.test(name) && !/\.testutil\.ts$/.test(name)) out.push(path);
  }
  return out;
}

describe('retired words', () => {
  it('are not on screen any more', () => {
    const found: string[] = [];
    for (const path of files(SRC)) {
      const file = relative(SRC, path).replaceAll('\\', '/');
      if (file.startsWith('lib/ai/') || SKIP.has(file)) continue;
      for (const text of visibleText(file, readFileSync(path, 'utf8'))) {
        for (const { item, word } of RETIRED) {
          const m = word.exec(text);
          if (m && !(ALLOWED[file] ?? []).some((piece) => text.includes(piece))) found.push(`${file}: "${m[0]}" (${item}) in ${JSON.stringify(text.trim().slice(0, 100))}`);
        }
      }
    }
    expect(found).toEqual([]);
  });

  it('catches what it is for and leaves code alone', () => {
    const hit = (file: string, src: string) => visibleText(file, src).some((t) => RETIRED.some(({ word }) => word.test(t)));
    expect(hit('x.svelte', '<button>Quick log</button>')).toBe(true);
    expect(hit('x.svelte', '<Row label="Training block" />')).toBe(true);
    expect(hit('x.svelte', '<div class="block text-body">Phase</div>')).toBe(false);
    expect(hit('x.ts', "const b = trainingBlocks.find((block) => block.id === id);")).toBe(false);
  });
});
