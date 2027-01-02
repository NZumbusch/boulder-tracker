import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

/*
 * Stage 0.4 of docs/ux-overhaul-plan.md: what a count or an estimate depends on comes in as an argument. These were
 * module-level values an App effect kept in step with trainingState, read behind the caller's back and silently
 * empty in tests; they are inputs now (`doneByImport`, `learned`, `SessionSettings`). This keeps them from coming back.
 */
const SRC = resolve(__dirname, '../..');
const GONE = /\b(setDoneByImport|isDoneByImport|learnFromWorkouts|learnedMinutes|forgetLearnedDurations|paceSettings|autoStartSettings)\b|doneByImport\.svelte|learnedDurations\.svelte/;

function files(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...files(path));
    else if (/\.(svelte|ts)$/.test(name) && path !== __filename) out.push(path);
  }
  return out;
}

describe('no hidden inputs', () => {
  it('the old registries are gone', () => {
    const hits = files(SRC).flatMap((path) =>
      readFileSync(path, 'utf8').split('\n').flatMap((line, i) => (GONE.test(line) ? [`${relative(SRC, path)}:${i + 1}: ${line.trim()}`] : [])),
    );
    expect(hits).toEqual([]);
  });
});
