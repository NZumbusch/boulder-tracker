import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

/*
 * Dates and lengths of time are written by `lib/format` only (stage 0.1 of docs/ux-overhaul-plan.md): one date order
 * (the device's), one way to write minutes ("3h 41m", never "221 min" beside it). This keeps hand-built copies out.
 *
 * Not scanned: `lib/format` itself, `lib/ai` (text a model reads, in fixed English on purpose), and tests.
 */
const SRC = resolve(__dirname, '../..');

/** Lines allowed to keep a hand-built " min", with the reason. Keyed by file, matched by a piece of the line. */
const MINUTES_ALLOWED: Record<string, string[]> = {
  // The quick-log text language: "15 min" is what the parser reads back.
  'lib/session/quickLog.ts': ['trim0(v.duration)} min'],
  // Timer presets run in fractions of a minute ("Every 1.5 min"), which whole minutes would round away.
  'lib/timer/presets.ts': ['s / 60} min', 'cadence ?? "?"} min'],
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

const scanned = files(SRC)
  .map((f) => ({ file: relative(SRC, f).replaceAll('\\', '/'), text: readFileSync(f, 'utf8') }))
  .filter(({ file }) => !file.startsWith('lib/format/') && !file.startsWith('lib/ai/'));

/** Every line matching `re` outside comments, as "file: line". */
function hits(re: RegExp, allowed: Record<string, string[]> = {}): string[] {
  const out: string[] = [];
  for (const { file, text } of scanned) {
    text.split('\n').forEach((line) => {
      const code = line.trim();
      if (code.startsWith('//') || code.startsWith('*') || code.startsWith('/*')) return;
      // The app's own log (Settings -> Log) is for finding what happened, not screen text.
      if (/\blog\.(debug|info|warn|error)\(/.test(line)) return;
      if (!re.test(line)) return;
      if ((allowed[file] ?? []).some((piece) => line.includes(piece))) return;
      out.push(`${file}: ${code.slice(0, 120)}`);
    });
  }
  return out;
}

describe('formatting goes through lib/format', () => {
  it('builds no dates by hand', () => {
    expect(hits(/toLocaleDateString|toLocaleTimeString|Intl\.DateTimeFormat\b/)).toEqual([]);
    expect(hits(/toLocaleString\([^)]*\{[^}]*\b(month|weekday|hour|dateStyle|timeStyle)\b/)).toEqual([]);
  });

  it('forces no locale on dates', () => {
    expect(hits(/toLocale\w*\(\s*["']en-(GB|US)["']/)).toEqual([]);
  });

  it('writes no minutes by hand ("45 min" beside "1h 52m")', () => {
    expect(hits(/\}\s?min\b(?![-\w=])|["'`]\s+min["'`]/, MINUTES_ALLOWED)).toEqual([]);
  });

  it('keeps the allow-list honest', () => {
    const stale = Object.entries(MINUTES_ALLOWED).flatMap(([file, pieces]) => {
      const text = scanned.find((s) => s.file === file)?.text ?? '';
      return pieces.filter((p) => !text.includes(p)).map((p) => `${file}: ${p}`);
    });
    expect(stale).toEqual([]);
  });
});
