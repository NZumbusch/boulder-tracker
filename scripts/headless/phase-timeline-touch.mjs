// Phase timeline by touch: a tap selects, a wobbly tap or a quick drag moves nothing, hold-then-drag moves (with Undo).
//   npx vite --port 5199 &   then   node scripts/headless/phase-timeline-touch.mjs
import { openApp } from './app.mjs';
const app = await openApp({ example: true, theme: 'light', scale: 1 });
const S = (b) => app.withState(b), ev = app.ev, sleep = (ms) => app.wait(ms);
const fails = []; let passes = 0;
const ok = (c, m) => { if (c) passes++; else { fails.push(m); console.log('FAIL:', m); } };
await app.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
await app.go('plan', 1500);
await ev(`document.querySelector('button[aria-label="Phases"]')?.click()`); await sleep(1500);
const blocksBefore = await S(`return JSON.stringify(s.trainingBlocks.map(b=>[b.id,b.startDate,b.endDate]))`);
// Pick the first visible phase bar in the timeline
const r = JSON.parse(await ev(`(()=>{const b=[...document.querySelectorAll('button[aria-pressed]')].find(x=>/^Power, /.test(x.getAttribute('aria-label')||'')); const q=b.getBoundingClientRect(); return JSON.stringify({x:q.x+q.width/2,y:q.y+q.height/2,label:b.getAttribute('aria-label')})})()`));
console.log('bar:', r.label);
const touch = (type, x, y) => app.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
// select it with a tap
await touch('touchStart', r.x, r.y); await touch('touchEnd', r.x, r.y); await sleep(600);
ok(await ev(`[...document.querySelectorAll('button[aria-pressed=true]')].some(b=>/Hold, then drag/.test(b.getAttribute('aria-label')))`), 'tapping selects the phase (hold to move)');
const isSel = () => ev(`[...document.querySelectorAll('button[aria-pressed=true]')].some(b=>/^Power, /.test(b.getAttribute('aria-label')))`);
const pos = async () => JSON.parse(await ev(`(()=>{const b=[...document.querySelectorAll('button[aria-pressed]')].find(x=>/^Power, /.test(x.getAttribute('aria-label')||'')); const q=b.getBoundingClientRect(); return JSON.stringify({x:q.x+q.width/2,y:q.y+q.height/2})})()`));
const select = async () => { if (!(await isSel())) { const p = await pos(); await touch('touchStart', p.x, p.y); await touch('touchEnd', p.x, p.y); await sleep(600); } return pos(); };
// 1. a wobbly tap
await touch('touchStart', r.x, r.y); await touch('touchMove', r.x + 6, r.y); await touch('touchEnd', r.x + 6, r.y); await sleep(700);
// 2. a quick drag without a hold
Object.assign(r, await select());
ok(await isSel(), 'selected again before the quick drag');
await touch('touchStart', r.x, r.y); await touch('touchMove', r.x + 40, r.y); await touch('touchMove', r.x + 120, r.y); await touch('touchEnd', r.x + 120, r.y); await sleep(900);
ok((await S(`return JSON.stringify(s.trainingBlocks.map(b=>[b.id,b.startDate,b.endDate]))`)) === blocksBefore, 'a wobbly tap and a quick drag without holding move nothing');
// 3. hold, then drag
Object.assign(r, await select());
await ev(`window.__pl=[]; for (const t of ['pointerdown','pointermove','pointerup','pointercancel','click']) document.addEventListener(t, e=>window.__pl.push(t+':'+Math.round(e.clientX)+':'+e.pointerType), true)`);
console.log('power before:', await S(`return JSON.stringify(s.trainingBlocks.filter(b=>b.name==='Power').map(b=>[b.startDate,b.endDate]))`), 'x', r.x, 'scrollLeft', await ev(`document.querySelector('[data-no-swipe]').scrollLeft`));
ok(await isSel(), 'selected again before the hold');
await touch('touchStart', r.x, r.y); await sleep(600);
for (let dx = 15; dx <= 120; dx += 15) { await touch('touchMove', r.x + dx, r.y); await sleep(30); }
console.log(await app.shot('tl-lifted'));
console.log('x before move', r.x, 'scrollLeft', await ev(`document.querySelector('[data-no-swipe]').scrollLeft`));
await touch('touchEnd', r.x + 120, r.y); await sleep(1500);
console.log('events', await ev(`window.__pl.join(' ')`));
console.log('power after:', await S(`return JSON.stringify(s.trainingBlocks.filter(b=>b.name==='Power').map(b=>[b.startDate,b.endDate]))`), 'scrollLeft', await ev(`document.querySelector('[data-no-swipe]').scrollLeft`));
ok((await S(`return JSON.stringify(s.trainingBlocks.map(b=>[b.id,b.startDate,b.endDate]))`)) !== blocksBefore, 'hold then drag moves it');
ok((await ev(`document.body.innerText`)).includes('Undo'), 'with an Undo');
console.log('errors:', app.errors.length ? app.errors : 'none');
console.log(`${passes} passed, ${fails.length} failed`);
app.close(); process.exit(0);
