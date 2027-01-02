import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

/*
 * The app is written in British English (D23 of docs/ux-overhaul-plan.md): Analyse, Organise, colour. "Organise" next
 * to "Analyze" was a finding of the UX review. This reads the text a person sees - markup text, labels, hints, and
 * string literals that read as prose - and fails on an American spelling.
 *
 * Not read: code (identifiers, CSS classes such as `text-center` and `transition-colors`, `style="color: …"`),
 * `lib/ai` (text a model reads), tests.
 */
const SRC = resolve(__dirname, '../..');

const US = /(?<![\w\-.$])(analyz(?:e|es|ed|er|ing)|organiz(?:e|es|ed|er|ing|ation)|customiz(?:e|ed|ing)|optimiz(?:e|ed|ing)|summariz(?:e|ed|ing)|recogniz(?:e|ed)|prioritiz(?:e|ed)|categoriz(?:e|ed)|personaliz(?:e|ed)|visualiz(?:e|ed|ation)|normaliz(?:e|ed)|minimiz(?:e|ed)|maximiz(?:e|ed)|color(?:s|ed|ful|ing)?|favorite(?:s)?|behavior(?:s)?|center(?:ed|s)?|catalog(?:s)?|gray|canceled|labeled|modeled|traveled)(?![\w\-:=(])/i;

/** Spellings that name stored data, not words for the screen. */
const ALLOWED: Record<string, string[]> = {
  // A migration's description names the old data's own field, `customized`.
  'lib/storage/migrations.ts': ["'customized' flag", 'marked custom'],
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

const STRING = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g;

/** The text of a file a person can read: markup text and labels (Svelte), and string literals that read as prose. */
export function visibleText(file: string, source: string): string[] {
  const texts: string[] = [];
  let code = source;
  if (file.endsWith('.svelte')) {
    const markup = source.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '');
    const scripts = [...source.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    const bare = markup.replace(/\s(class|style|href|src|id|for|bind:\w+|transition:\w+|use:\w+)=("[^"]*"|'[^']*'|\{[^}]*\})/g, '');
    const stripExpressions = (t: string) => {
      for (let prev = ''; prev !== t; ) [prev, t] = [t, t.replace(/\{[^{}]*\}/g, ' ')];
      return t;
    };
    for (const m of bare.matchAll(/>([^<>]+)</g)) texts.push(stripExpressions(m[1]));
    for (const m of bare.matchAll(/\s(?:aria-label|title|placeholder|label|hint|subtitle|alt|description|text)="([^"]*)"/g)) texts.push(m[1]);
    code = `${scripts.join('\n')}\n${[...markup.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1]).join('\n')}`;
  }
  code = code.replace(/^\s*(\/\/|\*|\/\*).*$/gm, '');
  for (const m of code.matchAll(STRING)) {
    const t = m[1] ?? m[2] ?? m[3] ?? '';
    if (/[A-Za-z]{3,} [A-Za-z]{2,}/.test(t)) texts.push(t);
  }
  return texts;
}

describe('British spelling on screen', () => {
  it('has no American spellings in what a person reads', () => {
    const found: string[] = [];
    for (const path of files(SRC)) {
      const file = relative(SRC, path).replaceAll('\\', '/');
      if (file.startsWith('lib/ai/')) continue;
      for (const text of visibleText(file, readFileSync(path, 'utf8'))) {
        const m = US.exec(text);
        if (!m || (ALLOWED[file] ?? []).some((piece) => text.includes(piece))) continue;
        found.push(`${file}: "${m[0]}" in ${JSON.stringify(text.trim().slice(0, 100))}`);
      }
    }
    expect(found).toEqual([]);
  });

  it('catches what it is for and leaves code alone', () => {
    const hit = (file: string, src: string) => visibleText(file, src).some((t) => US.test(t));
    expect(hit('x.svelte', '<button>Analyze the week</button>')).toBe(true);
    expect(hit('x.svelte', '<Row label="Pick a color" />')).toBe(true);
    expect(hit('x.ts', "const t = 'Customize tracked fields';")).toBe(true);
    expect(hit('x.svelte', '<div class="text-center transition-colors" style="color: red">Analyse</div>')).toBe(false);
    expect(hit('x.ts', "const c = phase.color; scrollIntoView({ behavior: 'smooth', block: 'center' });")).toBe(false);
    expect(hit('x.svelte', '<span>{cat.color}</span>')).toBe(false);
  });
});
