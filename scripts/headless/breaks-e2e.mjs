// End-to-end check of breaks in a live session and in the AI coach (2026-12-12), with assertions on the session state.
//   npx vite --port 5199 &   then   node scripts/headless/breaks-e2e.mjs [light|dark] [width]
import { openApp } from './app.mjs';
const theme = process.argv[2] || 'light';
const width = Number(process.argv[3] || 400);
const app = await openApp({ example: true, theme, width });
const fails = []; let passes = 0;
const ok = (c, m) => { if (c) passes++; else { fails.push(m); console.log('FAIL:', m); } };
const S = (b) => app.withState(b);
const J = async (b) => JSON.parse(await S(`return JSON.stringify((()=>{${b}})() ?? null)`));
const ev = app.ev, sleep = (ms) => app.wait(ms);
const text = () => ev(`document.body.innerText`);
const type = (sel, v) => ev(`(()=>{const el=document.querySelector(${JSON.stringify(sel)}); if(!el) return false; const p=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:el.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(p,'value').set.call(el, ${JSON.stringify(v)}); el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); return true})()`);
/** Click a button by exact aria-label or trimmed text inside the topmost open sheet (role=dialog that is not the session). */
const dclick = async (label, ms = 500) => { const f = await ev(`(()=>{const ds=[...document.querySelectorAll('[role=dialog]')]; const d=ds[ds.length-1]||document; const L=${JSON.stringify(label)}; const els=[...d.querySelectorAll('button')]; const el=els.find(e=>e.getAttribute('aria-label')===L)||els.find(e=>(e.textContent||'').trim()===L); if(el) el.click(); return !!el})()`); await sleep(ms); return f; };
const clickLabel = async (label, ms = 600) => { const f = await ev(`(()=>{const el=[...document.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')===${JSON.stringify(label)}); if(el) el.click(); return !!el})()`); await sleep(ms); return f; };
/** Move the open break's start back (simulates time passing). */
const age = (min) => S(`const ss=s.sessionStore; ss.session = {...ss.session, openBreak: {...ss.session.openBreak, startedAt: ss.session.openBreak.startedAt - ${min}*60000}}; ss.now=Date.now(); return 1`);
const W = () => J(`return s.sessionStore.workout`);

const name = await app.startLiveSession();
ok(!!name && !String(name).startsWith('no workout'), `a live session runs (${name})`);
await sleep(800);

// --- 1. A short pause is a breather ---
await clickLabel('Take a break');
ok((await text()).includes('Why the break?'), 'pausing shows the break panel');
await clickLabel('Back to it: end the break');
ok(!(await text()).includes('Why the break?') && ((await W()).breaks ?? []).length === 0, 'a short pause is not kept and not asked about');

// --- 2. A break with the reason picked in the panel: no question on resume ---
await clickLabel('Take a break');
await ev(`[...document.querySelectorAll('[role=radiogroup][aria-label="Reason for the break"] [role=radio]')].find(b=>b.textContent.trim()==='Rest')?.click()`); await sleep(300);
await type('input[placeholder^="A note - what you ate"]', 'drink and stretch');
await sleep(200);
await age(4);
await clickLabel('Back to it: end the break', 700);
let w = await W();
ok(w.breaks?.length === 1 && w.breaks[0].reason === 'rest' && w.breaks[0].note === 'drink and stretch' && Math.round(w.breaks[0].minutes) === 4, `panel reason and note kept: ${JSON.stringify(w.breaks)}`);
ok(!(await ev(`[...document.querySelectorAll('[role=dialog]')].some(d=>d.innerText.startsWith('Why the break?'))`)), 'no question when the reason was given');

// --- 3. No reason: resuming asks (always ask) ---
await clickLabel('Take a break');
await age(6);
await clickLabel('Back to it: end the break', 700);
ok(await ev(`[...document.querySelectorAll('h3,h2')].some(h=>h.textContent.trim()==='Why the break?')`), 'resuming without a reason asks why');
ok(await S(`return s.sessionStore.isPaused`), 'the session stays paused while asking');
await dclick('Food', 700);
w = await W();
ok(w.breaks?.length === 2 && w.breaks[1].reason === 'food', 'picked in the question: recorded as food');
ok(!(await S(`return s.sessionStore.isPaused`)), 'and the session runs on');
// Skip
await clickLabel('Take a break'); await age(3);
await clickLabel('Back to it: end the break', 600); await dclick('Skip', 600);
w = await W();
ok(w.breaks?.length === 3 && !w.breaks[2].reason, 'Skip keeps the break without a reason');

// --- 4. The notification's Resume: asked afterwards ---
await clickLabel('Take a break'); await age(5);
await S(`s.sessionStore.resume(); return 1`); await sleep(700);
ok(await ev(`[...document.querySelectorAll('h3,h2')].some(h=>h.textContent.trim()==='Why the break?')`), 'a resume that could not ask asks afterwards');
await dclick('Interrupted', 600);
w = await W();
ok(w.breaks?.[3]?.reason === 'interrupted', 'answered afterwards: interrupted');
console.log(await app.shot('brk-1-taken'));

// --- 5. Plan a break from the menu ---
await clickLabel('Edit, add an exercise, timer', 500);
await ev(`[...document.querySelectorAll('[role=menu] button, [role=menuitem], button')].find(b=>b.textContent.trim()==='Plan a break')?.click()`); await sleep(600);
ok((await text()).includes('Plan a break'), 'the planned-break sheet opens');
await ev(`[...document.querySelectorAll('[role=group][aria-label="Kind of break"] button')].find(b=>b.textContent.trim()==='Food')?.click()`); await sleep(100);
await type('input[inputmode=numeric]', '30');
await type('input[placeholder^="Dinner"]', 'Dinner: rice and chicken');
await dclick('Add break', 700);
w = await W();
ok(w.plannedBreaks?.length === 1 && w.plannedBreaks[0].minutes === 30 && w.plannedBreaks[0].kind === 'food', `planned break added: ${JSON.stringify(w.plannedBreaks)}`);
ok(await ev(`[...document.querySelectorAll('[data-row^="break:"]')].some(r=>/Food break[\\s\\S]*30 min/.test(r.innerText))`), 'its row shows in the list');
// On a narrow phone the header drops this part when it doesn't fit (data-fit, by design): check the element, not what shows.
ok(/\+\s*30m break/.test(await ev(`[...document.querySelectorAll('.fit-break')].map(e=>e.textContent).join(' ').replace(/\\u00a0/g,' ')`)), 'the header adds the planned break to the time left');
console.log(await app.shot('brk-2-planned'));
// Edit it: 40 min
await ev(`[...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||'').startsWith('Food break: change'))?.click()`); await sleep(500);
await type('input[inputmode=numeric]', '40'); await dclick('Save', 600);
ok((await W()).plannedBreaks[0].minutes === 40, 'planned break edited to 40 min');
await ev(`[...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||'').startsWith('Food break: change'))?.click()`); await sleep(500);
await type('input[inputmode=numeric]', '0'); await dclick('Save', 400);
ok((await text()).includes('A break is 1-240 minutes.'), 'a 0-minute break is refused');
await ev(`document.querySelectorAll('[role=dialog]')[document.querySelectorAll('[role=dialog]').length-1].querySelector('[aria-label="Close"]')?.click()`); await sleep(500);

// --- 6. Start it, count down, over, back to it ---
await clickLabel('Start the break now: Food break', 700);
let t = await text();
ok(await ev(`(document.querySelector('[data-row^="break:"]')?.innerText||'').includes('Under way')`), 'its row opens in place, under way');
ok(/left/.test(t), 'it counts down');
// The Time sheet has the break as a row of its own, at its place, with what is left of it.
await age(10); await sleep(800);
await ev(`[...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||'').startsWith('Time against the plan'))?.click()`); await sleep(800);
const sheet = await ev(`(()=>{const d=[...document.querySelectorAll('[role=dialog]')].pop(); return d ? d.innerText : ''})()`);
ok(/Food break\s*\n+\s*Now · ~30m left of 40m · 10m so far/.test(sheet), `the Time sheet lists the break under way: ${sheet.slice(sheet.indexOf('Food break'), sheet.indexOf('Food break') + 60)}`);
ok(/Breaks\s*\n?\s*\d+m · ~30m to come/.test(sheet) && sheet.includes('with break'), `the Time sheet totals the breaks and says the end includes it: ${JSON.stringify(sheet.slice(sheet.indexOf('Breaks'), sheet.indexOf('Breaks') + 40))} / ${sheet.includes('with break')}`);
console.log(await app.shot('brk-time-sheet'));
await ev(`[...document.querySelectorAll('[role=dialog]')].pop()?.querySelector('[aria-label="Close"]')?.click()`); await sleep(500);
await age(31); await sleep(1500);
t = await text();
ok(/over/.test(t) && t.includes('Time to go on'), 'over time: says so');
ok(t.includes('40 min break is over'), 'one message when the time is up');
console.log(await app.shot('brk-3-over'));
await ev(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Back to it')?.click()`); await sleep(700);
w = await W();
const pb = w.breaks.find((b) => b.plannedId);
ok(pb && pb.reason === 'food' && Math.round(pb.minutes) === 41, `planned break recorded against its plan: ${JSON.stringify(pb)}`);
ok(!(await ev(`[...document.querySelectorAll('h3,h2')].some(h=>h.textContent.trim()==='Why the break?')`)), 'a planned break needs no question (its kind is the reason)');
ok(await ev(`[...document.querySelectorAll('[data-row^="break:"]')].some(r=>/planned 40 min/.test(r.innerText) && /41m|41 min/.test(r.innerText))`), 'the row shows it taken, against its plan');

// --- 7. Finishing during a break records it; the saved session keeps breaks ---
await clickLabel('Take a break'); await age(2);
const done = await J(`return s.sessionStore.buildCompletedWorkout()`);
ok(done.breaks.length === 6 && done.plannedBreaks.length === 1, `finishing during a break records it: ${done.breaks.length} breaks`);
const summary = await S(`const mod=await import(performance.getEntriesByType('resource').map(r=>r.name).filter(n=>/ai\\/context\\.ts/.test(n)).pop()||'/src/lib/ai/context.ts'); return JSON.stringify(mod.summarizeWorkout(${JSON.stringify(done)}, s.exerciseTypes).breaks)`);
ok(/food 41 min \(planned 40\)/.test(summary) && /interrupted/.test(summary) && /rest 4 min \(unplanned\) - drink and stretch/.test(summary), `the coach's line for it: ${summary}`);
await S(`s.sessionStore.resume({reason:'rest'}); return 1`);

// --- 8. The AI plans a break into a phase session; it reaches the week and the live session ---
await S(`s.sessionStore.discard(); return 1`); await sleep(600);
const phase = await S(`const b=s.getDominantBlockForWeek(s.currentWeekId); return b ? s.phaseDefs.find(p=>p.id===b.phaseId).name : s.phaseDefs[0].name`);
const tplName = await S(`const b=s.getDominantBlockForWeek(s.currentWeekId); const pid=b?b.phaseId:s.phaseDefs[0].id; return (s.templates[pid]||[])[0]?.name || ''`);
// Its weekday too: a phase may have two sessions of the same name (the example's Deload week).
const tplDay = await S(`const b=s.getDominantBlockForWeek(s.currentWeekId); const pid=b?b.phaseId:s.phaseDefs[0].id; return (s.templates[pid]||[])[0]?.dayOfWeek || ''`);
ok(!!tplName, `the phase ${phase} has a session (${tplName})`);
const reply = JSON.stringify({ summary: 'Dinner break in the long session.', phases: [{ action: 'edit', name: phase, sessionChanges: [{ action: 'edit', match: { name: tplName, ...(tplDay ? { dayOfWeek: tplDay } : {}) }, set: { breaks: [{ after: 1, minutes: 25, kind: 'food', note: 'Wrap and a banana' }] } }] }] });
await S(`s.navigate('plan'); return 1`); await sleep(1200);
await ev(`window.__copied=''; navigator.clipboard.writeText=async(t)=>{window.__copied=t}`);
const opened = await S(`const mod=await import(performance.getEntriesByType('resource').map(r=>r.name).filter(n=>/state\\.svelte\\.ts/.test(n)).pop()); return typeof s.uiStore !== 'undefined'`);
// Open the AI coach from the Plan screen's button.
const found = await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>/AI Coach|AI coach/.test(b.getAttribute('aria-label')||b.textContent||'')); if(b) b.click(); return !!b})()`);
await sleep(1500);
ok(found && (await text()).includes('Change your plan'), 'the AI Coach opens (Change plan)');
const prompt = await S(`const mod=await import(performance.getEntriesByType('resource').map(r=>r.name).filter(n=>/ai\\/coachPrompt\\.ts/.test(n)).pop()||'/src/lib/ai/coachPrompt.ts'); return mod.buildCoachPromptFor(s,{mode:'generate',targetWeekIds:[s.currentWeekId],goal:'x',history:s.aiHistory})`);
ok(prompt.includes('BREAK (in a session\'s "breaks")'), 'the plan prompt teaches breaks');
await app.click('Copy prompt', 900);
await type('textarea[placeholder="Paste the AI\'s reply here…"]', reply); await sleep(900);
await app.click('Review', 900);
t = await text();
ok(/breaks: food break 25 min after item 1/.test(t), 'the review shows the break');
await ev(`[...document.querySelectorAll('button')].find(b=>/^\\s*Apply \\d+ of/.test(b.textContent))?.click()`); await sleep(2500);
const tpl = await J(`const b=s.getDominantBlockForWeek(s.currentWeekId); const pid=b?b.phaseId:s.phaseDefs[0].id; return s.templates[pid].find(t=>t.name===${JSON.stringify(tplName)}&&(!${JSON.stringify(tplDay)}||t.dayOfWeek===${JSON.stringify(tplDay)})).plannedBreaks`);
ok(tpl?.[0]?.minutes === 25 && tpl[0].at === 1 && tpl[0].note === 'Wrap and a banana', `applied to the phase's session: ${JSON.stringify(tpl)}`);
const wk = await J(`const ws=s.getWorkoutsForWeek(s.currentWeekId).filter(w=>w.notes===${JSON.stringify(tplName)}&&w.status==='planned'&&w.provisional); return ws.map(w=>w.plannedBreaks)`);
// Only sessions still generated from the phase follow it; a saved session (e.g. the example's) keeps its own plan.
ok(wk.length === 0 || wk.some((b) => b?.[0]?.minutes === 25), `weeks that follow the phase get it: ${JSON.stringify(wk)}`);

// --- 8. Outside the live session: the view and the editor show planned breaks in place ---
await S(`s.sessionStore.discard?.(); return 1`); await sleep(400);
const WMOD = `await import(performance.getEntriesByType('resource').map(r=>r.name).filter(n=>/workoutModal\\.svelte\\.ts/.test(n)).pop()||'/src/lib/workoutModal.svelte.ts')`;
const pid = await S(`const w=s.workouts.find(w=>w.status==='planned'&&w.exercises.length>=2&&!w.exercises[0].groupId); if(!w) return ''; const ex=w.exercises.map((e,i)=>i<2?{...e, prescribed:{...(e.prescribed||{}), notes: i===0?'MARK-ONE':'MARK-TWO'}}:e); await s.saveWorkout({...w, exercises: ex, provisional: undefined, plannedBreaks:[{id:'pb-in-place',at:1,minutes:20,kind:'food',note:'Snack'}]}); return String(w.id)`);
// The break row's text sits after the first exercise's card and before the second's.
const order = (mode) => S(`const wm=${WMOD}; wm.openWorkout(s.workouts.find(w=>w.id===${JSON.stringify(pid)}),'${mode}',false); await new Promise(r=>setTimeout(r,1200));
  const w=s.workouts.find(w=>w.id===${JSON.stringify(pid)}); const d=[...document.querySelectorAll('[role=dialog]')].pop()||document.body; const t=d.innerText;
  const res={ b: t.indexOf('Food break · 20 min'), first: t.indexOf('MARK-ONE'), second: t.indexOf('MARK-TWO') }; wm.closeWorkout(); await new Promise((done)=>setTimeout(done,500)); return JSON.stringify(res)`).catch((e) => JSON.stringify({ error: String(e) }));
ok(!!pid, `a planned session to try: ${pid}`);
for (const mode of ['view', 'edit']) {
  const raw = await order(mode); const o = typeof raw === "string" ? JSON.parse(raw) : raw;
  ok(o.first >= 0 && o.first < o.b && o.b < o.second, `${mode}: the planned break sits between the first and second exercise: ${JSON.stringify(o)}`);
}

console.log('errors:', app.errors.length ? app.errors : 'none');
console.log(`\n${passes} passed, ${fails.length} failed`);
if (fails.length) console.log(fails.map((f) => ' - ' + f).join('\n'));
app.close();
process.exit(0);
