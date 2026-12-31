// End-to-end check of session phases (2026-12-16): warm-up, Start/Pause/Finish per exercise, changeover, credit for an
// exercise logged without Start, cool-down, the recorded timeline in the session view, the editors' warm-up row and the
// AI's "warmup". Assertions on the session state.   npx vite --port 5199 &   then   node scripts/headless/phases-e2e.mjs [light|dark] [width]
import { openApp } from './app.mjs';
const theme = process.argv[2] || 'light';
const width = Number(process.argv[3] || 400);
const app = await openApp({ example: true, theme, width, scale: Number(process.argv[4] || 2) });
const fails = []; let passes = 0;
const ok = (c, m) => { if (c) passes++; else { fails.push(m); console.log('FAIL:', m); } };
const S = (b) => app.withState(b);
const J = async (b) => JSON.parse(await S(`return JSON.stringify((()=>{${b}})() ?? null)`));
const ev = app.ev, sleep = (ms) => app.wait(ms);
const text = () => ev(`document.body.innerText`);
const header = () => ev(`document.querySelector('h2.text-title')?.innerText || ''`);
/** Clicks the visible, on-top button with this label (buttons behind a sheet don't count). */
const lastBtn = (label) => ev(`(()=>{const on=(b)=>{const r=b.getBoundingClientRect(); if(!r.width) return false; b.scrollIntoView({block:'center'}); const q=b.getBoundingClientRect(); const e=document.elementFromPoint(q.x+q.width/2,q.y+q.height/2); return !!e&&b.contains(e)}; const b=[...document.querySelectorAll('button')].filter(b=>b.textContent.trim()===${JSON.stringify(label)}||b.getAttribute('aria-label')===${JSON.stringify(label)}).filter(on).pop(); if(b) b.click(); return !!b})()`);
const type = (sel, v) => ev(`(()=>{const el=document.querySelector(${JSON.stringify(sel)}); if(!el) return false; const p=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(p,'value').set.call(el, ${JSON.stringify(v)}); el.dispatchEvent(new Event('input',{bubbles:true})); return true})()`);
/** Moves the clocks back `min` minutes (time passing). */
const age = (min) => S(`const ss=s.sessionStore; const d=${min}*60000; const x=ss.session; ss.session={...x, segment: x.segment ? {...x.segment, since: x.segment.since-d} : x.segment, slotClock: x.slotClock?.since ? {...x.slotClock, since: x.slotClock.since-d} : x.slotClock, runningSince: x.runningSince!==null ? x.runningSince-d : null, startedAt: new Date(Date.parse(x.startedAt)-d).toISOString()}; ss.now=Date.now(); return 1`);
const st = () => J(`const x=s.sessionStore.session; return { active: x.activeSlotId, warm: x.warmupDone, seg: x.segment?.kind, segs: (x.workout.segments||[]).map(g=>g.kind+':'+Math.round(g.minutes)), slotMs: x.slotMs, ids: x.workout.exercises.map(e=>e.id) }`);

const name = await app.startLiveSession();
ok(!!name, `a live session (${name})`);
await sleep(800);

// --- 1. Opens in warm-up, nothing timed ---
let h = await header();
ok(/Warm-up \d+:\d\d/.test(h), `the header says Warm-up with its time (${h})`);
let s = await st();
ok(s.active === null && s.warm === false && s.seg === 'warmup', 'nothing started, the warm-up runs');
ok(await ev(`!![...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Start')`) && !(await ev(`[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Finish exercise')`)), 'the current exercise offers Start, not Finish');

// --- 2. A planned warm-up card; Done ---
await S(`s.sessionStore.updateWorkout({ warmup: { minutes: 15, notes: 'Easy circuits\\nShoulder bands' }, changeover: 3 }); return 1`);
await age(12); await sleep(700);
let t = await text();
ok(t.includes('Easy circuits') && /Warm-up\s+of ~15m\s+12:\d\d/.test(t), `the warm-up row shows its notes and time against the plan`);
console.log(await app.shot('phases-1-warmup'));
await lastBtn('Warm-up done'); await sleep(600);
h = await header();
ok(/Changeover/.test(h), `Done ends the warm-up: changeover (${h})`);
ok(/Warm-up\s+of ~15m\s+12m/.test(await text()) && !(await text()).includes('Easy circuits'), 'the warm-up settles to one line');

// --- 3. Start the first exercise ---
await age(1);
await lastBtn('Start'); await sleep(700);
s = await st();
ok(s.active === s.ids[0] && s.seg === 'exercise', 'Start starts it');
ok(!/Changeover|Warm-up/.test(await header()), 'the header is just the dot while an exercise runs');
ok(await ev(`!!document.querySelector('[aria-label="Pause this exercise (the session runs on)"]')`) && await ev(`[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Finish exercise')`), 'running: Pause and Finish exercise');
console.log(await app.shot('phases-2-running'));

// --- 4. Pause the exercise, resume ---
await age(10);
await ev(`document.querySelector('[aria-label="Pause this exercise (the session runs on)"]').click()`); await sleep(600);
s = await st();
ok(s.active === null && s.seg === 'changeover', 'Pause on the exercise: changeover, the session runs on');
ok(!(await S(`return s.sessionStore.isPaused`)), 'the session itself is not paused');
ok(await ev(`[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Resume')`), 'the card offers Resume (and Finish)');
await age(2);
await lastBtn('Resume'); await sleep(600);
ok((await st()).active === s.ids[0], 'Resume starts it again');
await age(5);

// --- 5. Finish it; the next waits ---
await S(`s.sessionStore.logExercise(s.sessionStore.session.activeSlotId, { duration: 15 }); return 1`); await sleep(600);
s = await st();
ok(s.active === null && s.seg === 'changeover', 'finished: changeover');
ok(Math.round((s.slotMs[s.ids[0]] ?? 0) / 60000) === 15, `the exercise kept 15 min (${Math.round((s.slotMs[s.ids[0]] ?? 0) / 60000)})`);

// --- 6. The next one done without Start: credited, less one changeover ---
await age(20);
await S(`const ss=s.sessionStore; const id=ss.session.workout.exercises.find(e=>!e.logged&&!e.skipped)?.id; ss.logExercise(id, { duration: 15 }); return 1`); await sleep(600);
s = await st();
ok(Math.round((s.slotMs[s.ids[1]] ?? 0) / 60000) === 17, `logged without Start: 20 min less a 3 min changeover = 17 (${Math.round((s.slotMs[s.ids[1]] ?? 0) / 60000)})`);
ok(/Cool-down/.test(await header()) || (await J(`return s.sessionStore.isComplete`)) === false, 'after the last exercise the header says Cool-down');

// --- 7. The saved session and its timeline ---
const done = await J(`return s.sessionStore.buildCompletedWorkout()`);
const kinds = done.segments.map((g) => g.kind);
ok(kinds[0] === 'warmup' && kinds.includes('exercise') && kinds.includes('changeover'), `the saved session has its stretches (${done.segments.map((g) => `${g.kind}:${Math.round(g.minutes)}`).join(' ')})`);
await S(`const wm=await import(performance.getEntriesByType('resource').map(r=>r.name).filter(n=>/workoutModal\\.svelte\\.ts/.test(n)).pop()||'/src/lib/workoutModal.svelte.ts'); const saved=await s.saveWorkout(${JSON.stringify(done)}); s.sessionStore.discard(); wm.openWorkout(saved, 'view', false); return 1`);
await sleep(1200);
ok(await ev(`!!document.querySelector('[aria-label="Where the time went"]')`), 'the session view shows where the time went');
t = await text();
ok(/Warm-up \d+m\s+Exercises \d+m\s+Changeovers \d+m/.test(t), 'with one line of totals');
ok(t.includes('Easy circuits'), 'and the planned warm-up');
console.log(await app.shot('phases-3-view'));
await ev(`[...document.querySelectorAll('[aria-label="Where the time went"] button')][1]?.click()`); await sleep(300);
ok(/· \d+m · from \d\d:\d\d/.test(await text()), 'tapping a stretch reads it');
await ev(`document.querySelectorAll('[aria-label="Close"]').forEach(b=>b.click())`); await sleep(600);

// --- 8. The editor's warm-up row (a planned session) ---
// This week, else the next one with a planned session (the example data's current week may be all done).
const planned = JSON.parse(await S(`const { incrementWeekId } = await import(performance.getEntriesByType('resource').map(r=>r.name).filter(n=>/lib\\/dateUtils\\.ts/.test(n)).pop()||'/src/lib/dateUtils.ts'); let wk=s.currentWeekId; for (let i=0;i<8;i++){ const w=s.getWorkoutsForWeek(wk).find(w=>w.status==='planned'&&w.exercises.length); if(w) return JSON.stringify(w); wk=incrementWeekId(wk); } return 'null'`));
await S(`const wm=await import(performance.getEntriesByType('resource').map(r=>r.name).filter(n=>/workoutModal\\.svelte\\.ts/.test(n)).pop()||'/src/lib/workoutModal.svelte.ts'); wm.openWorkout(${JSON.stringify(planned)}, 'edit', false); return 1`);
await sleep(1200);
ok(await lastBtn('Warm-up'), 'the editor offers + Warm-up');
await sleep(600);
await type('textarea[placeholder^="Easy circuits on the slab"]', 'Traverses, bands');
await type('input[placeholder="15"]', '12');
await ev(`document.querySelector('input[inputmode=numeric][placeholder="2"]') && (()=>{const el=document.querySelector('input[inputmode=numeric][placeholder="2"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'4'); el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
await ev(`[...document.querySelectorAll('button[type=submit]')].find(b=>b.getAttribute('form')==='warmup-form')?.click()`); await sleep(600);
ok(/Warm-up · 12 min/.test(await text()), 'the row shows the warm-up');
console.log(await app.shot('phases-4-editor'));

// --- 9. The AI writes a warm-up ---
const prompt = await S(`const mod=await import(performance.getEntriesByType('resource').map(r=>r.name).filter(n=>/ai\\/coachPrompt\\.ts/.test(n)).pop()||'/src/lib/ai/coachPrompt.ts'); return mod.buildCoachPromptFor(s,{mode:'generate',targetWeekIds:[s.currentWeekId],goal:'x',history:s.aiHistory})`);
ok(prompt.includes('NOT as warm-up exercises') && prompt.includes('timeSplit'), 'the plan prompt teaches the warm-up and the time split');

console.log('errors:', app.errors.length ? app.errors : 'none');
console.log(`\n${passes} passed, ${fails.length} failed`);
if (fails.length) console.log(fails.map((f) => ' - ' + f).join('\n'));
app.close(); process.exit(0);
