// End-to-end check of the rebuilt live session list (2026-12-31): one row per exercise, circuit and break, the running
// state (green play pip), a due break (Skip / Start break, the exercise's Start stepping back), the break under way in
// its row, correcting a taken break, going past a planned break (skips it, with Undo), and Edit showing every break.
//   npx vite --port 5199 &   then   node scripts/headless/session-rows-e2e.mjs [light|dark] [width] [shots]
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
const shot = async (name) => { if (shots) console.log('shot:', await app.shot(`rows-${name}-${theme}-${width}`)); };
const type = (sel, v) => ev(`(()=>{const el=[...document.querySelectorAll('[role=dialog]')].pop()?.querySelector(${JSON.stringify(sel)}); if(!el) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el, ${JSON.stringify(v)}); el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); return true})()`);
const clickLabel = async (label, ms = 600) => { const f = await ev(`(()=>{const el=[...document.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')===${JSON.stringify(label)}); if(el) el.click(); return !!el})()`); await sleep(ms); return f; };
const clickIn = async (rowSel, text, ms = 600) => { const f = await ev(`(()=>{const r=document.querySelector(${JSON.stringify(rowSel)}); const b=r && [...r.querySelectorAll('button')].find(b=>(b.textContent||'').trim()===${JSON.stringify(text)}); if(b) b.click(); return !!b})()`); await sleep(ms); return f; };
const dclick = async (label, ms = 500) => { const f = await ev(`(()=>{const d=[...document.querySelectorAll('[role=dialog]')].pop(); const L=${JSON.stringify(label)}; const els=[...d.querySelectorAll('button')]; const el=els.find(e=>e.getAttribute('aria-label')===L)||els.find(e=>(e.textContent||'').trim()===L); if(el) el.click(); return !!el})()`); await sleep(ms); return f; };
const rowText = (key) => ev(`document.querySelector('[data-row=${JSON.stringify(key)}]')?.innerText ?? ''`);
const rowHas = (key, cls) => ev(`!!document.querySelector('[data-row=${JSON.stringify(key)}] .${cls.replace(/\//g, '\\\\/')}')`);
const rowKeys = () => ev(`[...document.querySelectorAll('[data-row]')].map(r=>r.dataset.row)`);
const age = (min) => S(`const ss=s.sessionStore; ss.session = {...ss.session, openBreak: {...ss.session.openBreak, startedAt: ss.session.openBreak.startedAt - ${min}*60000}}; ss.now=Date.now(); return 1`);

const name = await app.startLiveSession();
ok(!!name, `a live session (${name})`);
await sleep(800);
// Two solo exercises at the front, a planned food break after the first; auto-start off (this checks the list, not it).
await S(`s.updateTunable?.('session.autoStart', 0); return 1`);
const ids = await J(`return s.sessionStore.exercises.map(e=>e.id)`);
await S(`const ss=s.sessionStore; ss.regroupExercises({ exercises: ss.exercises.map(e=>({...e, groupId: undefined})), groups: [] }); ss.setPlannedBreaks([{ id: 'pb-food', at: 1, minutes: 20, kind: 'food', note: 'Banana' }]); ss.updateWorkout({ warmup: undefined }); ss.endWarmup(); return 1`);
await sleep(700);
const [a, b] = ids;

// --- 1. One list: exercise, the break, exercise ---
let keys = await rowKeys();
ok(keys[0] === a && keys[1] === 'break:pb-food' && keys[2] === b, `rows in order: ${keys.slice(0, 3).join(', ')}`);
ok(/Next/.test(await rowText(a)), 'the exercise in focus says Next');
await shot('1-next');

// --- 2. Running: green play pip and its clock ---
await clickIn(`[data-row="${a}"]`, 'Start', 700);
ok(await rowHas(a, 'bg-success'), 'running: the pip is green');
ok(/Running/.test(await rowText(a)) && /\d+:\d\d/.test(await rowText(a)), 'running: says so, with its clock');
ok(await ev(`[...document.querySelector('[data-row="${a}"]').querySelectorAll('button')].some(b=>/Finish exercise/.test(b.textContent))`), 'running: Finish exercise');
await shot('2-running');
// Paused by hand: grey ❚❚
await clickLabel('Pause this exercise (the session runs on)', 600);
ok(/Paused/.test(await rowText(a)) && !(await rowHas(a, 'bg-success')), 'paused: says so, not green');
// Logged: the break is due.
await S(`s.sessionStore.logExercise(${JSON.stringify(a)}, { duration: 10 }); return 1`); await sleep(700);
ok(/Its turn/.test(await rowText('break:pb-food')), 'logged: the break says it is its turn');
ok(await ev(`[...document.querySelector('[data-row="break:pb-food"]').querySelectorAll('button')].some(b=>/Start break/.test(b.textContent))`), 'the due break has Start break');
ok(await ev(`(()=>{const btn=[...document.querySelector('[data-row="${b}"]').querySelectorAll('button')].find(x=>x.textContent.trim()==='Start'); return !!btn && !btn.className.includes('btn-primary')})()`), "the next exercise's Start steps back while the break is due");
await shot('3-due');

// --- 3. Skip and take it back ---
await clickIn('[data-row="break:pb-food"]', 'Skip', 600);
ok((await J(`return s.sessionStore.session.skippedBreaks`))?.includes('pb-food') && /Skipped/.test(await rowText('break:pb-food')), 'Skip: skipped, and the row says so');
await clickLabel('Take the skip back: Food break', 600);
ok(!(await J(`return s.sessionStore.session.skippedBreaks ?? []`)).includes('pb-food') && /Its turn/.test(await rowText('break:pb-food')), 'undo the skip: due again');

// --- 4. The footer Break starts the due one; it runs in its row ---
await clickLabel('Start the planned break', 700);
ok((await J(`return s.sessionStore.openBreak?.plannedId`)) === 'pb-food', 'the footer Break started the planned one');
let t = await rowText('break:pb-food');
ok(/Under way/.test(t) && /left/.test(t) && /Why the break\?/.test(t) && /Back to it/.test(t), 'under way: countdown, why, and Back to it in its row');
ok(!/Why the break\?/.test(await rowText(b)) && !(await ev(`[...document.querySelector('[data-row="${b}"]').querySelectorAll('button')].some(x=>x.textContent.trim()==='Start')`)), 'the next exercise folds to its line meanwhile');
ok(await ev(`(()=>{const f=[...document.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')==='Back to it: end the break'); return !!f && f.className.includes('btn-secondary')})()`), 'the footer says Back to it, quietly');
await shot('4-break-running');
await age(22); await sleep(1200);
ok(/Over its time/.test(await rowText('break:pb-food')), 'over its time: says so');
await clickIn('[data-row="break:pb-food"]', 'Back to it', 800);
t = await rowText('break:pb-food');
ok(/planned 20m\b/.test(t) && /22m|22 min/.test(t), `taken: its time against the plan (${t.replace(/\n/g, ' | ')})`);

// --- 5. Correct a taken break ---
await clickLabel('Food break: change it', 700);
// The top layer is the one with the highest z-index (the layer stack), not the last in the page.
const topText = () => ev(`[...document.querySelectorAll('[aria-modal="true"]')].filter(e=>e.getClientRects().length).sort((a,b)=>Number(getComputedStyle(a).zIndex)-Number(getComputedStyle(b).zIndex)).pop()?.innerText ?? ''`);
ok((await topText()).includes('Break taken'), 'tapping the taken break opens its sheet');
await type('input[inputmode=numeric][aria-label*="inutes"], input[inputmode=numeric]:last-of-type', '15');
const saved = await dclick('Save', 700);
const taken = await J(`return s.sessionStore.workout.breaks.find(b=>b.plannedId==='pb-food')`);
ok(saved && taken && Math.round(taken.minutes) === 15, `corrected to 15 min: ${JSON.stringify(taken)}`);

// --- 6. An unplanned break is a row where it was taken ---
await clickLabel('Take a break', 600);
keys = await rowKeys();
ok(keys.includes('open') && /Under way/.test(await rowText('open')), 'an unplanned break runs as a row');
await age(5);
await clickIn('[data-row="open"]', 'Rest', 300);
await clickIn('[data-row="open"]', 'Back to it', 800);
keys = await rowKeys();
ok(keys.some((k) => k.startsWith('taken:')) && !keys.includes('open'), 'afterwards it stays as a taken row');

// --- 7. Going past a planned break skips it (with Undo) ---
await S(`const ss=s.sessionStore; ss.setPlannedBreaks([...ss.workout.plannedBreaks, { id: 'pb-rest', at: 2, minutes: 5, kind: 'rest' }]); return 1`); await sleep(400);
const c = ids[2];
if (c) {
  await S(`s.sessionStore.startExercise(${JSON.stringify(c)}); return 1`); await sleep(700);
  ok((await J(`return s.sessionStore.session.skippedBreaks ?? []`)).includes('pb-rest'), 'starting an exercise past a pending break skips it');
  ok(await ev(`document.body.innerText.includes('Rest skipped') || document.body.innerText.includes('Rest break skipped')`), 'a toast says so');
  await ev(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Undo')?.click()`); await sleep(600);
  ok(!(await J(`return s.sessionStore.session.skippedBreaks ?? []`)).includes('pb-rest'), 'Undo takes the skip back');
}

// --- 8. Edit shows every break; tap one to change it, remove one with Undo; Break and Exercise in the add row ---
await clickLabel('Edit, add an exercise, timer', 500);
await ev(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Edit exercises')?.click()`); await sleep(700);
const labels = await ev(`[...document.querySelectorAll('[aria-label^="Drag "]')].map(e=>e.getAttribute('aria-label'))`);
ok(labels.includes('Drag Food break to move it') && labels.includes('Drag Break to move it'), `Edit lists the breaks with handles: ${labels.filter((l) => /break/i.test(l)).join(', ')}`);
ok(await ev(`(()=>{const t=document.body.innerText; return ['Exercise','Circuit','Test','Break'].every(w=>[...document.querySelectorAll('button')].some(b=>b.textContent.trim()===w))})()`), 'the add row: Exercise, Circuit, Test, Break');
ok(await ev(`!!document.querySelector('[aria-label="Done"]')`), 'a done exercise carries a check');
await shot('5-edit');
await clickLabel('Rest break: change it', 600).then(async (f) => f || clickLabel('Rest: change it', 600));
ok((await topText()).includes('break'), 'tapping a planned break in Edit opens its sheet');
await ev(`[...document.querySelectorAll('[role=dialog]')].pop()?.querySelector('[aria-label="Close"]')?.click()`); await sleep(500);
const restName = await ev(`[...document.querySelectorAll('button')].find(b=>/^Remove Rest/.test(b.getAttribute('aria-label')||''))?.getAttribute('aria-label')`);
await clickLabel(restName, 600);
ok(!(await J(`return s.sessionStore.workout.plannedBreaks.map(p=>p.id)`)).includes('pb-rest'), `removed in Edit (${restName})`);
await ev(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Undo')?.click()`); await sleep(600);
ok((await J(`return s.sessionStore.workout.plannedBreaks.map(p=>p.id)`)).includes('pb-rest'), 'Undo puts it back');
// A drop as the drag library reports it: the food break moved to the end of the list.
const moved = await S(`const ss=s.sessionStore; const mod=await import(performance.getEntriesByType('resource').map(r=>r.name).filter(n=>/session\\/editList\\.ts/.test(n)).pop()||'/src/lib/session/editList.ts'); const l=mod.editList(ss.workout); const e=l.find(x=>x.id==='break:pb-food'); const order=[...l.filter(x=>x!==e), e]; ss.arrangeList(order, { exercises: ss.exercises, groups: ss.workout.groups }); return JSON.stringify(ss.workout.plannedBreaks.find(p=>p.id==='pb-food').at)`);
const n = await S(`const mod=await import(performance.getEntriesByType('resource').map(r=>r.name).filter(n=>/exercise\\/groups\\.ts/.test(n)).pop()||'/src/lib/exercise/groups.ts'); return mod.workoutItems(s.sessionStore.workout).length`);
ok(Number(moved) === n, `a break dropped last goes after the last item (${moved} of ${n})`);
ok((await J(`return s.sessionStore.workout.breaks.find(b=>b.plannedId==='pb-food').at`)) === n, 'its taken record moves with it');

// --- 9. The session editor's Reorder lists the breaks as rows that drag ---
await S(`s.sessionStore.discard(); return 1`); await sleep(600);
const WMOD = `await import(performance.getEntriesByType('resource').map(r=>r.name).filter(n=>/workoutModal\\.svelte\\.ts/.test(n)).pop()||'/src/lib/workoutModal.svelte.ts')`;
const pid = await S(`const w=s.workouts.find(w=>w.status==='planned'&&w.exercises.length>=2); if(!w) return ''; await s.saveWorkout({...w, provisional: undefined, plannedBreaks:[{id:'pb-ed',at:1,minutes:25,kind:'food'}]}); const wm=${WMOD}; wm.openWorkout(s.workouts.find(x=>x.id===w.id),'edit',false); return String(w.id)`);
await sleep(1200);
ok(!!pid, 'a planned session open in the editor');
await ev(`[...[...document.querySelectorAll('[role=dialog]')].pop().querySelectorAll('button')].find(b=>b.textContent.trim()==='Reorder')?.click()`); await sleep(700);
const reorder = await ev(`[...[...document.querySelectorAll('[role=dialog]')].pop().querySelectorAll('[aria-label$="drag to move it"]')].map(e=>e.getAttribute('aria-label'))`);
ok(reorder.includes('Food break: drag to move it'), `Reorder lists the break: ${JSON.stringify(reorder)}`);
await shot('6-editor-reorder');

console.log('errors:', app.errors.length ? app.errors : 'none');
console.log(`\n${passes} passed, ${fails.length} failed`);
if (fails.length) console.log(fails.map((f) => ' - ' + f).join('\n'));
app.close();
process.exit(0);
