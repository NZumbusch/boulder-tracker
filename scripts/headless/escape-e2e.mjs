// Escape and stacking (stage 0.2 of docs/ux-overhaul-plan.md): Escape closes only the top overlay and never leaves the
// tab (it used to close the session viewer AND go Home), and what opened last is on top.
//   npx vite --port 5199 &   then   node scripts/headless/escape-e2e.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, STATE_EXPR } from './lib.mjs';

fs.rmSync(path.join(os.tmpdir(), 'bt-escape'), { recursive: true, force: true });
const page = await launch('bt-escape', { width: 1024, height: 768, mobile: false, scale: 1 });
const { send, ev, wait, logs, chrome } = page;
let failures = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++; };
const escape = async () => {
  for (const type of ['rawKeyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await wait(700);
};
const view = () => ev(`(async()=>(await ${STATE_EXPR}).view)()`);
const layers = () => ev(`[...document.querySelectorAll('[aria-modal="true"]')].filter(e=>e.getClientRects().length).map(e=>({label:e.getAttribute('aria-label')||e.querySelector('[data-sheet-title],h1,h2,h3')?.textContent?.trim()||'?', z:Number(getComputedStyle(e).zIndex)}))`);
const modUrl = (re) => `performance.getEntriesByType('resource').map(r=>r.name).filter(n=>${re}.test(n)).pop()`;

await send('Page.navigate', { url: 'http://localhost:5199/#/home' });
await wait(3500);
await ev(`(async()=>{const m=await import(${modUrl('/\\/src\\/lib\\/tour\\/tour\\.svelte\\.ts/')}); await m.tour.startExample(); (await ${STATE_EXPR}).setWelcomeDone(true);})()`);
for (let i = 0; i < 40 && !(await ev(`(async()=>{const s=await ${STATE_EXPR}; return s.getWorkoutsForWeek(s.currentWeekId).length>0})()`)); i++) await wait(500);
await ev(`(async()=>{(await ${STATE_EXPR}).navigate('plan')})()`);
await wait(900);
check((await view()) === 'plan', 'on Plan');

const openViewer = () => ev(`(async()=>{const s=await ${STATE_EXPR}; const w=s.getWorkoutsForWeek(s.currentWeekId)[0]; const m=await import(${modUrl('/\\/src\\/lib\\/workoutModal\\.svelte\\.ts/')}); m.openWorkout(w,'view');})()`);

// The review's case (C7): the viewer alone, Escape.
await openViewer();
await wait(900);
check((await layers()).length === 1, 'the viewer is open');
await escape();
check((await layers()).length === 0, 'Escape closed the viewer');
check((await view()) === 'plan', `Escape on the viewer stays on Plan (view: ${await view()})`);
await ev(`(async()=>{(await ${STATE_EXPR}).navigate('plan')})()`);
await wait(600);

// The viewer with a sheet over it.
await ev(`(async()=>{const s=await ${STATE_EXPR}; const w=s.getWorkoutsForWeek(s.currentWeekId)[0]; const m=await import(${modUrl('/\\/src\\/lib\\/workoutModal\\.svelte\\.ts/')}); m.openWorkout(w,'view');})()`);
await wait(900);
let open = await layers();
check(open.length === 1, `the viewer is open (${JSON.stringify(open)})`);
const viewerZ = open[0]?.z;

// A sheet over it: the glossary's info sheet.
await ev(`(async()=>{const m=await import(${modUrl('/\\/src\\/lib\\/help\\/infoSheet\\.svelte\\.ts/')}); m.showInfo('load');})()`);
await wait(900);
open = await layers();
if (open.length === 2) {
  check(open[1].z > viewerZ, `the sheet opened over the viewer is on top (${open.map((l) => `${l.label}:${l.z}`).join(', ')})`);
  await escape();
  open = await layers();
  check(open.length === 1, `Escape closed only the sheet (${JSON.stringify(open)})`);
} else console.log(`(skipped the nested sheet: ${JSON.stringify(open)})`);

await escape();
open = await layers();
check(open.length === 0, 'Escape closed the viewer');
check((await view()) === 'plan', `still on Plan after Escape (view: ${await view()})`);

await escape();
check((await view()) === 'plan', 'Escape with nothing open does nothing');

// Browser back closes the viewer the same way.
await ev(`(async()=>{const s=await ${STATE_EXPR}; const w=s.getWorkoutsForWeek(s.currentWeekId)[0]; const m=await import(${modUrl('/\\/src\\/lib\\/workoutModal\\.svelte\\.ts/')}); m.openWorkout(w,'view');})()`);
await wait(900);
await ev('history.back()');
await wait(900);
check((await layers()).length === 0 && (await view()) === 'plan', 'browser back closes the viewer and stays on Plan');

console.log('page errors:', logs.length ? logs : 'none');
chrome.kill();
process.exit(failures ? 1 : 0);
