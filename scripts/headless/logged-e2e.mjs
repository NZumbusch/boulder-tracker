// End-to-end check of sessions already done, told to the plan coach (2026-12-28), and of adding a break to a done
// session in its editor.   npx vite --port 5199 &   then   node scripts/headless/logged-e2e.mjs [light|dark] [width] [shots]
import { openApp } from './app.mjs';
const theme = process.argv[2] || 'light';
const width = Number(process.argv[3] || 400);
const shots = process.argv[4] === 'shots';
const app = await openApp({ example: true, theme, width });
const fails = []; let passes = 0;
const ok = (c, m) => { if (c) passes++; else { fails.push(m); console.log('FAIL:', m); } };
const S = (b) => app.withState(b);
const J = async (b) => JSON.parse(await S(`return JSON.stringify(await (async()=>{${b}})() ?? null)`));
const ev = app.ev, sleep = (ms) => app.wait(ms);
const text = () => ev(`(()=>{const ds=[...document.querySelectorAll('[role=dialog]')]; return (ds[ds.length-1]||document.body).innerText})()`);
const type = (sel, v) => ev(`(()=>{const ds=[...document.querySelectorAll('[role=dialog]')]; const d=ds[ds.length-1]||document; const el=d.querySelector(${JSON.stringify(sel)}); if(!el) return false; const p=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:el.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(p,'value').set.call(el, ${JSON.stringify(v)}); el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); return true})()`);
const dclick = async (label, ms = 600) => { const f = await ev(`(()=>{const ds=[...document.querySelectorAll('[role=dialog]')]; const d=ds[ds.length-1]||document; const L=${JSON.stringify(label)}; const els=[...d.querySelectorAll('button')]; const el=els.find(e=>e.getAttribute('aria-label')===L)||els.find(e=>(e.textContent||'').trim()===L); if(el) el.click(); return !!el})()`); await sleep(ms); return f; };
const shot = async (name) => { if (shots) console.log('shot:', await app.shot(`logged-${name}-${theme}-${width}`)); };

// Two days ago, at 13:00: a four-hour session with a food break, free bouldering and some spray wall.
const day = await J(`const d=new Date(); d.setDate(d.getDate()-2); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')`);
const types = await J(`return s.exerciseTypes.filter(t=>!t.archived).map(t=>t.name)`);
const climb = types.find((n) => /boulder/i.test(n)) ?? types[0];
const other = types.find((n) => n !== climb) ?? climb;
ok(!!climb, `an exercise to log: ${climb} / ${other}`);
const reply = JSON.stringify({
  summary: 'Logged the long session.',
  logged: [{ date: day, startTime: '13:00', minutes: 240, name: 'Long bouldering day', notes: 'Strong start, skin went at the end',
    exercises: [{ exerciseTypeName: climb, values: { duration: 120, notes: 'LOG-MARK' } }, { exerciseTypeName: other, values: { duration: 30 } }, { exerciseTypeName: climb, values: { duration: 40 } }],
    breaks: [{ after: 1, minutes: 40, kind: 'food', note: 'Pasta' }], warmup: { minutes: 10 } }],
});
const before = await J(`return s.workouts.filter(w=>w.status==='completed').length`);

// --- 1. The coach prompt teaches it when the request tells of a session done ---
const prompt = await S(`const mod=await import(performance.getEntriesByType('resource').map(r=>r.name).filter(n=>/ai\\/coachPrompt\\.ts/.test(n)).pop()||'/src/lib/ai/coachPrompt.ts'); return mod.buildCoachPromptFor(s,{mode:'generate',targetWeekIds:[s.currentWeekId],goal:'Plan next week, and add the session I did on Thursday',history:s.aiHistory})`);
ok(prompt.includes('"logged" - sessions I ALREADY DID'), 'the plan prompt teaches logging a session done');

// --- 2. Paste, review, apply ---
await S(`s.navigate('plan'); return 1`); await sleep(1200);
await ev(`window.__copied=''; navigator.clipboard.writeText=async(t)=>{window.__copied=t}`);
const found = await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>/AI Coach|AI coach/.test(b.getAttribute('aria-label')||b.textContent||'')); if(b) b.click(); return !!b})()`);
await sleep(1500);
ok(found, 'the AI Coach opens');
await app.click('Copy prompt', 900);
await type('textarea[placeholder="Paste the AI\'s reply here…"]', reply); await sleep(900);
await app.click('Review', 900);
let t = await text();
ok(/Sessions you did/i.test(t), 'the review has a "Sessions you did" section');
ok(t.includes('Long bouldering day') && /240 min \(200 min training, 40 min of breaks\)/.test(t), `the review shows the times: ${t.slice(0, 400).replace(/\n/g, ' | ')}`);
ok(/not rated yet/.test(t), 'the review says it comes in unrated');
await shot('review');
await ev(`[...document.querySelectorAll('button')].find(b=>/^\\s*Apply \\d+ of/.test(b.textContent))?.click()`); await sleep(2500);
const w = await J(`return s.workouts.find(w=>w.notes==='Long bouldering day')`);
ok(w?.status === 'completed' && w.loadFactor === 0 && w.actualDuration === 200, `stored done and unrated, 200 min training: ${JSON.stringify(w && { status: w.status, loadFactor: w.loadFactor, actualDuration: w.actualDuration })}`);
ok(w?.breaks?.length === 1 && w.breaks[0].reason === 'food' && w.breaks[0].at === 1, `its break as taken: ${JSON.stringify(w?.breaks)}`);
ok(w?.exercises?.[0]?.logged?.notes === 'LOG-MARK' && w.exercises[0].logged.duration === 120, 'what was done is logged, not planned');
ok((await J(`return s.workouts.filter(w=>w.status==='completed').length`)) === before + 1, 'one more done session');
const inWeek = await J(`return s.getWorkoutsForWeek(${JSON.stringify(w?.weekId)}).some(x=>x.id===${JSON.stringify(w?.id)})`);
ok(inWeek, 'its week lists it');

// --- 3. The view: the break in place, Not rated yet with Rate ---
const WMOD = `await import(performance.getEntriesByType('resource').map(r=>r.name).filter(n=>/workoutModal\\.svelte\\.ts/.test(n)).pop()||'/src/lib/workoutModal.svelte.ts')`;
const open = (mode) => S(`const wm=${WMOD}; wm.openWorkout(s.workouts.find(w=>w.id===${JSON.stringify(w?.id)}),'${mode}',false); await new Promise(r=>setTimeout(r,1300)); return 1`);
await open('view');
t = await text();
ok(/Not rated yet/.test(t), 'the view asks to rate it');
const iBreak = t.search(/Food break|Food/), iMark = t.indexOf('LOG-MARK');
ok(iMark >= 0 && iBreak > iMark, `the food break sits after the first exercise: break ${iBreak}, first ${iMark}`);
await shot('view');
await S(`const wm=${WMOD}; wm.closeWorkout(); return 1`); await sleep(600);

// --- 4. The editor: add a break taken by hand ---
await open('edit');
ok(await dclick('Break', 800), 'a done session has a Break button in its editor');
t = await text();
ok(t.includes('A break you took') && t.includes('Pain') && t.includes('Interrupted'), 'the sheet asks why, with every reason');
await shot('taken-sheet');
await dclick('Pain', 200);
await type('input[inputmode="numeric"]', '15');
await type('input[maxlength="200"]', 'Left ring finger');
await dclick('Add break', 700);
t = await text();
ok(!t.includes('A break you took') && /Pain/.test(t), 'the break shows in the editor');
// Tap it again to change it.
const tapped = await ev(`(()=>{const ds=[...document.querySelectorAll('[role=dialog]')]; const d=ds[ds.length-1]||document; const b=[...d.querySelectorAll('button')].find(b=>/Pain/.test(b.textContent||'')&&/15/.test(b.textContent||'')); if(b) b.click(); return !!b})()`);
await sleep(700);
ok(tapped && (await text()).includes('Break taken'), 'tapping it opens it to change');
await dclick('Save', 600);
await shot('editor');
await ev(`(()=>{const ds=[...document.querySelectorAll('[role=dialog]')]; const d=ds[ds.length-1]||document; const b=[...d.querySelectorAll('footer button')].find(b=>(b.textContent||'').trim()==='Save'); if(b) b.click(); return !!b})()`);
await sleep(1500);
const after = await J(`return s.workouts.find(w=>w.id===${JSON.stringify(w?.id)})`);
const pain = after?.breaks?.find((b) => b.reason === 'pain');
ok(after?.breaks?.length === 2 && pain?.minutes === 15 && pain.note === 'Left ring finger' && pain.at === 3, `saved with the session: ${JSON.stringify(after?.breaks)}`);
ok(after?.actualDuration === 200, 'the training time stays as it was');

console.log('errors:', app.errors.length ? app.errors : 'none');
console.log(`\n${passes} passed, ${fails.length} failed`);
if (fails.length) console.log(fails.map((f) => ' - ' + f).join('\n'));
app.close();
process.exit(0);
