// End-to-end check of the next exercise starting by itself (2026-12-28): the setting, the start after the changeover
// (from when it was due), the "X started" toast with Undo, the hold after a hand pause, "right away", and the warm-up.
//   npx vite --port 5199 &   then   node scripts/headless/autostart-e2e.mjs [light|dark] [width] [shots]
import { openApp } from './app.mjs';
const theme = process.argv[2] || 'light';
const width = Number(process.argv[3] || 400);
const shots = process.argv[4] === 'shots';
const app = await openApp({ example: true, theme, width });
const fails = []; let passes = 0;
const ok = (c, m) => { if (c) passes++; else { fails.push(m); console.log('FAIL:', m); } };
const S = (b) => app.withState(b);
const J = async (b) => JSON.parse(await S(`return JSON.stringify((()=>{${b}})() ?? null)`));
const ev = app.ev, sleep = (ms) => app.wait(ms);
const text = () => ev(`document.body.innerText`);
const shot = async (name) => { if (shots) console.log('shot:', await app.shot(`autostart-${name}-${theme}-${width}`)); };
/** Moves the session's clocks back `min` minutes (time passing). */
const age = (min) => S(`const ss=s.sessionStore; const d=${min}*60000; const x=ss.session; ss.session={...x, segment: x.segment ? {...x.segment, since: x.segment.since-d} : x.segment, settledAt: x.settledAt ? x.settledAt-d : x.settledAt, slotClock: x.slotClock?.since ? {...x.slotClock, since: x.slotClock.since-d} : x.slotClock, runningSince: x.runningSince!==null ? x.runningSince-d : null, startedAt: new Date(Date.parse(x.startedAt)-d).toISOString()}; ss.now=Date.now(); return 1`);
const st = () => J(`const x=s.sessionStore.session; return { active: x.activeSlotId, seg: x.segment?.kind, since: x.segment?.since, held: !!x.autoStartHeld, ids: x.workout.exercises.map(e=>e.id), cur: x.workout.exercises[x.currentIndex]?.id }`);

// --- 1. The setting: on by default, after the changeover ---
ok((await S(`return s.tunable('session.autoStart')`)) === 1, 'Start the next exercise: after the changeover by default');
ok((await S(`return s.tunableOn('session.autoEndWarmup')`)) === false, 'End the warm-up by itself: off by default');
await S(`s.navigate('settings'); return 1`); await sleep(800);
const go = (re) => ev(`(()=>{const b=[...document.querySelectorAll('button,a')].find(b=>${re}.test((b.textContent||'').trim())); if(b) b.click(); return !!b})()`);
let opened = await go('/^Sessions & timer/'); await sleep(900);
opened = opened && await go('/^Live session/'); await sleep(900);
let t = await text();
ok(opened && t.includes('Start the next exercise') && t.includes('End the warm-up by itself'), 'Settings → Live sessions lists both');
ok(await ev(`[...document.querySelectorAll('select')].some(s=>[...s.options].map(o=>o.text).join('|')==='Off: I tap Start|After the changeover|Right away' && s.selectedOptions[0].text==='After the changeover')`), 'a select with the three choices, on "After the changeover"');
await shot('settings');

// --- 2. A session: first exercise started by hand, logged; the next starts after the changeover ---
const name = await app.startLiveSession();
ok(!!name, `a live session (${name})`);
await sleep(800);
await S(`s.sessionStore.updateWorkout({ changeover: 3 }); return 1`);
let x = await st();
await S(`s.sessionStore.startExercise(${JSON.stringify(x.ids[0])}); return 1`); await sleep(300);
await age(10);
await S(`s.sessionStore.logExercise(${JSON.stringify(x.ids[0])}, { duration: 10 }); return 1`); await sleep(600);
x = await st();
ok(x.active === null && x.seg === 'changeover', 'logged: changeover');
await age(2); await sleep(1500);
ok((await st()).active === null, 'two minutes in (the session says 3): still changeover');
await age(5); await sleep(1600);
x = await st();
ok(x.active === x.cur && x.seg === 'exercise', `past the changeover the exercise in focus started by itself (${x.active})`);
const ageOfStart = await S(`return Math.round((Date.now() - s.sessionStore.session.segment.since)/60000)`);
ok(ageOfStart === 4, `started from when it was due, 4 min ago (${ageOfStart})`);
t = await text();
ok(/started/.test(t) && await ev(`[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Undo')`), 'a toast says it started, with Undo');
await shot('started');

// --- 3. Undo: back to changeover, held ---
await ev(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Undo')?.click()`); await sleep(700);
x = await st();
ok(x.active === null && x.seg === 'changeover' && x.held, 'Undo: changeover again, held');
const coMin = await S(`return Math.round((Date.now() - s.sessionStore.session.segment.since)/60000)`);
ok(coMin === 7, `the changeover has its whole time back (${coMin} min)`);
await age(10); await sleep(1500);
ok((await st()).active === null, 'held: nothing starts by itself');
// Start by hand clears the hold.
await S(`s.sessionStore.startExercise(${JSON.stringify(x.cur)}); return 1`); await sleep(300);
ok(!(await st()).held, 'Start by hand clears the hold');

// --- 4. Right away ---
await S(`s.setTunable('session.autoStart', 2); return 1`); await sleep(400);
x = await st();
const remaining = x.ids.filter((id) => id !== x.active);
await S(`s.sessionStore.logExercise(${JSON.stringify(x.active)}, { duration: 10 }); return 1`); await sleep(600);
x = await st();
ok(remaining.length < 2 || (x.active && x.seg === 'exercise'), `right away: logging one starts the next at once (${x.active})`);

// --- 5. Off ---
await S(`s.setTunable('session.autoStart', 0); return 1`); await sleep(400);
if (x.active) { await S(`s.sessionStore.logExercise(${JSON.stringify(x.active)}, { duration: 10 }); return 1`); await sleep(500); }
await age(20); await sleep(1500);
x = await st();
ok(x.active === null, 'off: nothing starts by itself');
await S(`s.setTunable('session.autoStart', 1); return 1`);
await S(`s.sessionStore.discard(); return 1`); await sleep(600);

// --- 6. The warm-up, with its setting ---
await S(`s.setTunable('session.autoEndWarmup', true); return 1`);
await app.startLiveSession(); await sleep(800);
await S(`s.sessionStore.updateWorkout({ warmup: { minutes: 15 } }); return 1`);
await age(10); await sleep(1500);
ok((await st()).seg === 'warmup', '10 of 15 warm-up minutes: still warming up');
await age(6); await sleep(1600);
x = await st();
ok(x.seg === 'exercise' && x.active === x.cur, 'past the planned warm-up the first exercise started by itself');
await S(`s.setTunable('session.autoEndWarmup', false); s.sessionStore.discard(); return 1`);

console.log('errors:', app.errors.length ? app.errors : 'none');
console.log(`\n${passes} passed, ${fails.length} failed`);
if (fails.length) console.log(fails.map((f) => ' - ' + f).join('\n'));
app.close();
process.exit(0);
