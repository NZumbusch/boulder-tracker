// End-to-end check of habits, goals, food and the AI Food mode (data 3.40) on a fresh install, with assertions on the stored data.
//   npx vite --port 5199 &   then   node scripts/headless/habits-e2e.mjs [light|dark] [width]   (takes a few minutes)
import { openApp } from './app.mjs';
const theme = process.argv[2] || 'light';
const width = Number(process.argv[3] || 400);
const app = await openApp({ theme, width, height: 860 });
const fails = []; let passes = 0;
const ok = (cond, msg) => { if (cond) passes++; else { fails.push(msg); console.log('FAIL:', msg); } };
const S = (body) => app.withState(body);
const J = async (body) => JSON.parse(await S(`return JSON.stringify((()=>{${body}})() ?? null)`));
const ev = app.ev;
const sleep = (ms) => app.wait(ms);
/** Sets an input/textarea by selector (nth match) the way typing does. */
const type = (sel, value, nth = 0) => ev(`(()=>{const el=[...document.querySelectorAll(${JSON.stringify(sel)})][${nth}]; if(!el) return false; const proto=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto,'value').set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); return true})()`);
const clickSel = (sel, nth = 0) => ev(`(()=>{const el=[...document.querySelectorAll(${JSON.stringify(sel)})][${nth}]; if(el) el.click(); return !!el})()`);
const clickLabelStarts = (prefix) => ev(`(()=>{const el=[...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||'').startsWith(${JSON.stringify(prefix)})); if(el) el.click(); return !!el})()`);
const text = () => ev(`document.body.innerText`);
/** Clicks a button by exact aria-label or text inside the topmost open dialog (sheet). */
const dclick = async (label, ms = 500) => { const f = await ev(`(()=>{const ds=[...document.querySelectorAll('[role=dialog]')]; const d=ds[ds.length-1]||document; const L=${JSON.stringify(label)}; const els=[...d.querySelectorAll('button')]; const el=els.find(e=>e.getAttribute('aria-label')===L)||els.find(e=>(e.textContent||'').trim()===L); if(el) el.click(); return !!el})()`); await sleep(ms); return f; };
const entries = () => J(`return s.habitEntries.map(e=>[e.habitId,e.date,e.value])`);
const habitId = async (name) => (await J(`return s.habitDefs.find(h=>h.name===${JSON.stringify(name)})?.id ?? null`));

await app.skipWelcome();
await ev(`window.confirm=()=>true; window.__copied=''; navigator.clipboard.writeText=async(t)=>{window.__copied=t}`);
// A Hypertrophy phase running today, and 8 weeks of weigh-ins.
const today = await S(`return s.todayIso`);
await S(`
  const t=new Date(s.todayIso+'T00:00:00Z');
  const list=[]; for(let d=0; d<56; d+=2){ const dt=new Date(t.getTime()-d*864e5).toISOString().slice(0,10); list.push({id:'bw'+d,metricId:'bodyweight',date:dt,value:Math.round((70-(0.3/7)*d+((d/2)%2?0.5:-0.5))*10)/10}); }
  await s.importDailyMetrics(list,[{id:'bodyweight',name:'Bodyweight',unit:'kg'}]);
  return 1;`);
const hyp = await S(`const p=s.phaseDefs.find(p=>/hypertrophy/i.test(p.name)) || s.phaseDefs[0]; return p.id`);
const hypName = await S(`return s.phaseDefs.find(p=>p.id===${JSON.stringify(hyp)}).name`);
await S(`await s.saveTrainingBlocks ? 1 : 1; return 1`);
const blockSaved = await S(`try { const b={id:'e2e-b',name:${JSON.stringify(hypName)},phaseId:${JSON.stringify(hyp)},startDate:new Date(Date.parse(s.todayIso)-14*864e5).toISOString().slice(0,10),endDate:new Date(Date.parse(s.todayIso)+28*864e5).toISOString().slice(0,10)}; const st=await import(performance.getEntriesByType('resource').map(r=>r.name).filter(n=>/storage\\/index\\.ts/.test(n)).pop()||'/src/lib/storage/index.ts'); await st.storage.saveTrainingBlock ? await st.storage.saveTrainingBlock(b) : await st.storage.saveTrainingBlocks([...(await st.storage.getTrainingBlocks()), b]); await s.refresh(); return s.trainingBlocks.some(x=>x.id==='e2e-b') } catch(e) { return 'ERR '+e.message }`);
ok(blockSaved === true, `seed a ${hypName} block: ${blockSaved}`);
await app.go('home', 1500);

/** Opens today's habits from Home's Check in strip (4.2), unless they are open. */
const openHabits = async () => { if (!(await ev(`!!document.querySelector('[aria-label="Add or edit habits"]')`))) { await clickLabelStarts('Habits:'); await sleep(700); } };
/** Closes the sheet on top. */
const closeTop = (ms = 600) => dclick('Close', ms);

// --- 1. Empty state: no habits chip on Home; the pitch is a step in Get started (2.14 of the UX overhaul) ---
let t = await text();
ok(!t.includes('pick a starter or make your own') && !(await clickLabelStarts('Habits:')), 'no habits chip (and no pitch) on Home without habits');
ok(t.includes('Track daily habits'), 'Get started offers the habits step');
await ev(`[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Track daily habits'))?.click()`); await sleep(700);
const first = await ev(`(()=>{const ds=[...document.querySelectorAll('[role=dialog]')]; const d=ds[ds.length-1]||document; const b=[...d.querySelectorAll('button.chip')].find(b=>b.textContent.trim()==='Creatine'); if(b) b.click(); return !!b})()`);
await sleep(500);
ok(first, 'starter chip Creatine exists in the editor');
await closeTop();
ok(await clickLabelStarts('Habits:'), 'after the first starter Check in has a Habits chip'); await sleep(700);
ok(await ev(`!!document.querySelector('[aria-label="Add or edit habits"]')`), 'it opens the habits with their + chip');
await clickSel('[aria-label="Add or edit habits"]'); await sleep(700);
for (const name of ['Protein', 'Water', 'Energy', 'Alcohol']) {
  const found = await ev(`(()=>{const b=[...document.querySelectorAll('button.chip')].find(b=>b.textContent.trim()===${JSON.stringify(name)}); if(b) b.click(); return !!b})()`);
  await sleep(400);
  ok(found, `Quick add ${name} in the editor`);
}
await closeTop();
let defs = await J(`return s.habitDefs.map(h=>h.name)`);
ok(JSON.stringify(defs) === JSON.stringify(['Creatine', 'Protein', 'Water', 'Energy', 'Alcohol']), `starters added in order: ${defs}`);
console.log(await app.shot('e2e-1-card'));

// --- 2. Yes/no toggles in place ---
const cr = await habitId('Creatine');
await clickLabelStarts('Creatine:'); await sleep(400);
ok((await entries()).some(([h, d, v]) => h === cr && d === today && v === 1), 'tapping Creatine logs it');
await clickLabelStarts('Creatine:'); await sleep(400);
ok(!(await entries()).some(([h]) => h === cr), 'tapping again clears it');
await clickLabelStarts('Creatine:'); await sleep(400);
t = await text();
ok(/2 of 4 done/.test(t), `n of m: creatine and the untouched alcohol cap kept; 1-5 not counted (got ${t.match(/\d+ of \d+ done/)?.[0]})`);

// --- 3. Counter ---
const wa = await habitId('Water');
await clickLabelStarts('Water:'); await sleep(400);
ok(await ev(`!!document.querySelector('[aria-label="One more"]')`), 'Water opens a stepper');
for (let i = 0; i < 3; i++) { await clickSel('[aria-label="One more"]'); await sleep(250); }
await clickSel('[aria-label="One less"]'); await sleep(300);
ok((await entries()).some(([h, , v]) => h === wa && v === 2), 'stepper: 3 up, 1 down = 2');
console.log(await app.shot('e2e-2-counter'));
await dclick('Close', 300); await openHabits();

// --- 4. Amount ---
const pr = await habitId('Protein');
await clickLabelStarts('Protein:'); await sleep(400);
await type('input[inputmode=decimal][placeholder^="Target"]', '120,5'); await sleep(100);
await app.click('Save', 400);
ok((await entries()).some(([h, , v]) => h === pr && v === 120.5), 'amount saved with a decimal comma');
await clickLabelStarts('Protein:'); await sleep(400);
await clickSel('button.text-primary.min-h-8'); await sleep(400);
ok((await entries()).some(([h, , v]) => h === pr && v === 140), '"Hit the target" sets 140');

// --- 5. Scale ---
const en = await habitId('Energy');
await clickLabelStarts('Energy:'); await sleep(400);
await ev(`[...document.querySelectorAll('[role=radio]')].find(b=>b.textContent.trim()==='4')?.click()`); await sleep(400);
ok((await entries()).some(([h, , v]) => h === en && v === 4), 'scale set to 4');
t = await text();
ok(/3 of 4 done/.test(t), `after creatine, protein and the untouched alcohol cap: 3 of 4 (got ${t.match(/\d+ of \d+ done/)?.[0]})`);

// --- 6. A day back ---
await clickSel('[aria-label="The day before"]'); await sleep(400);
t = await text();
ok(t.includes('Yesterday: '), 'stepping back shows Yesterday in the subtitle');
await clickLabelStarts('Creatine:'); await sleep(400);
const yesterday = await S(`return new Date(Date.parse(s.todayIso)-864e5).toISOString().slice(0,10)`);
ok((await entries()).some(([h, d]) => h === cr && d === yesterday), 'a tap on Yesterday logs yesterday');
for (let i = 0; i < 8; i++) await clickSel('[aria-label="The day before"]');
await sleep(300);
ok(await ev(`document.querySelector('[aria-label="The day before"]').disabled`), 'cannot step back more than 6 days');
for (let i = 0; i < 8; i++) await clickSel('[aria-label="The day after"]');
await sleep(400);
ok(await ev(`document.querySelector('[aria-label="The day after"]').disabled`) && !(await text()).includes('Yesterday:'), 'back to today');

// --- 7. Food note ---
await ev(`[...document.querySelectorAll('button')].find(b=>b.textContent.includes('What did you eat today?'))?.click()`); await sleep(400);
await type('textarea[placeholder^="Oats and a shake"]', 'Oats with whey, chicken rice, pasta'); await app.click('Save', 500);
ok((await J(`return s.foodNotes.map(n=>[n.date,n.text])`)).some(([d, x]) => d === today && x.startsWith('Oats with whey')), 'food note saved for today');
ok((await text()).includes('Oats with whey, chicken rice, pasta'), 'food note shown on the card');

// --- 8. Editor: add, edit, delete, archive, restore ---
await clickSel('[aria-label="Edit habits and goals"]'); await sleep(700);
await dclick('Add a habit', 400);
await type('input[placeholder="Creatine, protein, water..."]', 'Omega-3');
await ev(`[...document.querySelectorAll('[role=group][aria-label="Habit type"] button')].find(b=>b.textContent.trim()==='Yes / no').click()`); await sleep(200);
ok(!(await ev(`!!document.querySelector('input[placeholder="Optional"]')`)), 'yes/no shows no target field');
await ev(`[...document.querySelectorAll('[role=group][aria-label="Habit type"] button')].find(b=>b.textContent.trim()==='Counter').click()`); await sleep(200);
ok(await ev(`!!document.querySelector('input[placeholder="Optional"]')`), 'counter shows a target field');
await ev(`[...document.querySelectorAll('[role=group][aria-label="Habit type"] button')].find(b=>b.textContent.trim()==='Yes / no').click()`); await sleep(200);
await ev(`[...document.querySelectorAll('button.chip')].find(b=>b.textContent.trim()==='Supplements')?.click()`); await sleep(100);
await dclick('Add', 500);
ok((await J(`return s.habitDefs.find(h=>h.name==='Omega-3')`))?.group === 'Supplements', 'Omega-3 added in Supplements');
// duplicate name refused
await dclick('Add a habit', 300);
await type('input[placeholder="Creatine, protein, water..."]', ' creatine ');
await dclick('Add', 400);
ok((await text()).includes('There is a habit called Creatine already.'), 'duplicate name refused');
await dclick('Cancel', 300);
// edit Water's target
await clickSel('[aria-label="Edit Water"]'); await sleep(300);
await type('input[placeholder="Optional"]', '10'); await dclick('Save', 500);
ok((await J(`return s.habitDefs.find(h=>h.name==='Water').target`)) === 10, 'Water target edited to 10');
// Alcohol has no entries -> delete
await clickSel('[aria-label="Edit Alcohol"]'); await sleep(300);
await dclick('Delete', 600);
ok(!(await J(`return s.habitDefs.some(h=>h.name==='Alcohol')`)), 'Alcohol (no entries) deleted');
// Water has entries -> archive, then restore
await clickSel('[aria-label="Edit Water"]'); await sleep(300);
await dclick('Archive', 600);
ok((await J(`return s.habitDefs.find(h=>h.name==='Water').archived`)) === true, 'Water (with entries) archived');
ok((await entries()).some(([h]) => h === wa), 'its entries are kept');
await ev(`document.querySelector('details summary')?.click()`); await sleep(300);
await dclick('Restore', 500);
ok(!(await J(`return s.habitDefs.find(h=>h.name==='Water').archived`)), 'Water restored');
console.log(await app.shot('e2e-3-editor'));

// --- 9. Goals for the running phase ---
await ev(`[...document.querySelectorAll('[role=group][aria-label="Edit"] button')].find(b=>b.textContent.trim()==='Goals').click()`); await sleep(500);
await ev(`(()=>{const s=document.querySelector('select'); s.value=${JSON.stringify(hyp)}; s.dispatchEvent(new Event('change',{bubbles:true}))})()`); await sleep(300);
await ev(`[...document.querySelectorAll('[role=group][aria-label="Bodyweight goal"] button')].find(b=>b.textContent.trim()==='Rate').click()`); await sleep(200);
await type('input[placeholder="+0.25"]', '0.4');
await type('input[aria-label="Protein target"]', '170');
await ev(`[...document.querySelectorAll('button[type=submit]')].find(b=>b.textContent.includes('Save goals'))?.click()`); await sleep(600);
const gs = await J(`return s.goalSets`);
ok(gs.length === 1 && gs[0].id === `phase:${hyp}` && gs[0].weight?.kgPerWeek === 0.4 && gs[0].habitTargets?.[pr] === 170, `phase goals saved: ${JSON.stringify(gs)}`);
// Always: a protein target the phase overrides
await ev(`(()=>{const s=document.querySelector('select'); s.value='global'; s.dispatchEvent(new Event('change',{bubbles:true}))})()`); await sleep(300);
await type('input[aria-label="Protein target"]', '130');
await ev(`[...document.querySelectorAll('button[type=submit]')].find(b=>b.textContent.includes('Save goals'))?.click()`); await sleep(600);
ok((await J(`return s.goalsOn(s.todayIso).habitTargets[${JSON.stringify(pr)}]`)) === 170, 'during the phase its target (170) wins over Always (130)');
ok((await J(`return s.goalsOn('2030-01-01').habitTargets[${JSON.stringify(pr)}]`)) === 130, 'outside it Always (130) applies');
// bad input
await ev(`(()=>{const s=document.querySelector('select'); s.value=${JSON.stringify(hyp)}; s.dispatchEvent(new Event('change',{bubbles:true}))})()`); await sleep(300);
await type('input[placeholder="+0.25"]', '5');
await ev(`[...document.querySelectorAll('button[type=submit]')].find(b=>b.textContent.includes('Save goals'))?.click()`); await sleep(400);
ok((await text()).includes('between -1.5 and +1.5'), 'an absurd rate is refused');
await type('input[placeholder="+0.25"]', '0.4');
console.log(await app.shot('e2e-4-goals'));

// --- 10. Meal plan ---
await ev(`[...document.querySelectorAll('[role=group][aria-label="Edit"] button')].find(b=>b.textContent.trim()==='Meal plans').click()`); await sleep(500);
for (const dt of ['training', 'rest']) {
  await ev(`[...document.querySelectorAll('[role=group][aria-label="Kind of day"] button')].find(b=>b.textContent.trim().startsWith(${JSON.stringify(dt === 'training' ? 'Training' : 'Rest')})).click()`); await sleep(300);
  await type('textarea[aria-label="Breakfast: what to eat"]', dt === 'training' ? 'Oats, whey, banana' : 'Eggs on toast');
  await type('textarea[aria-label="Lunch: what to eat"]', dt === 'training' ? 'Rice, chicken' : 'Lentil salad');
  await ev(`[...document.querySelectorAll('button[type=submit]')].find(b=>b.textContent.trim()==='Save').click()`); await sleep(500);
}
const mp = await J(`return s.mealPlans.map(m=>[m.id,m.meals.length])`);
ok(JSON.stringify(mp.sort()) === JSON.stringify([['global:rest', 2], ['global:training', 2]]), `meal plans saved, empty meals dropped: ${JSON.stringify(mp)}`);

// --- 11. Card after editing ---
await closeTop();
t = await text();
ok(/Protein\s*140\/170/.test(t), `the card shows the phase's protein target (${t.match(/Protein[^\n]*/)?.[0]})`);
ok(/goal \+0\.4 kg\/week/.test(t), 'the weight goal line shows the phase goal');
ok(/Meal plan · (Rest|Training) day/.test(t), 'the meal plan for today\'s kind of day is offered');
await ev(`[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Meal plan ·'))?.click()`); await sleep(300);
ok(/Eggs on toast|Oats, whey, banana/.test(await text()), 'the meal plan opens');
console.log(await app.shot('e2e-5-card-after'));

// --- 12. Bodyweight chart goal line ---
await closeTop();
ok(await ev(`[...document.querySelectorAll('button')].some(b=>/^Habits: \\d+ of \\d+ done today$/.test(b.getAttribute('aria-label')||''))`), 'the chip counts the day');
await app.click('Log…: pain, bodyweight, a send or a test result', 600);
await ev(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith('Bodyweight'))?.click()`); await sleep(800);
t = await text();
ok(/Goal \+0\.4 kg\/week: /.test(t), `bodyweight sheet states the goal (${t.match(/Goal [^\n]*/)?.[0]})`);
ok(await ev(`[...document.querySelectorAll('[role=slider] path')].some(p=>p.getAttribute('stroke-dasharray')==='5 4')`), 'the goal is drawn as a dashed line');
console.log(await app.shot('e2e-6-bodyweight'));
await closeTop(500); await openHabits();

// --- 13. AI Food mode: prompt, paste, review, apply, undo ---
await clickSel('[aria-label="Edit habits and goals"]'); await sleep(600);
await app.click('Plan it with the AI coach', 1500);
t = await text();
ok(t.includes('Food, weight and habits'), 'the AI Coach opens in Food mode');
await ev(`[...document.querySelectorAll('button.chip')].find(b=>b.textContent.trim()==='Meal plans')?.click()`); await sleep(200);
await app.click('Copy prompt', 800);
const prompt = await ev(`window.__copied`);
ok(prompt.includes('MY HABITS') && prompt.includes('- Creatine: yes/no') && prompt.includes('Oats with whey, chicken rice, pasta'), 'the copied prompt carries habits and food notes');
ok(prompt.includes(`- ${hypName}: weight: +0.4 kg/week; Protein: 170`), 'the prompt carries the phase goals by name');
ok(prompt.includes('What I want: Write simple meal plans'), 'the preset is the request');
ok(!prompt.includes('"weeks"'), 'the food prompt does not offer plan changes');
const reply = JSON.stringify({
  summary: 'More protein, creatine kept, a water target.',
  habits: [{ action: 'add', name: 'Vegetables', kind: 'count', unit: 'servings', target: 3, group: 'Food' }, { action: 'edit', name: 'Water', target: 9 }],
  bodyGoals: [{ phase: hypName, habitTargets: { Vegetables: 4 }, note: 'Protein at every meal' }],
  mealPlans: [{ dayType: 'trip', meals: [{ name: 'Crag lunch', text: 'Wraps, nuts, fruit' }] }],
});
await type('textarea[placeholder="Paste the AI\'s reply here…"]', reply); await sleep(800);
await app.click('Review', 800);
t = await text();
t = t.toLowerCase();
for (const s of ['habits', 'weight & habit goals', 'meal plans', '+ vegetables', '~ water', `goals · ${hypName.toLowerCase()}`, 'meal plan · trip day']) ok(t.includes(s), `review shows "${s}"`);
console.log(await app.shot('e2e-7-review'));
// untick the habit the goal depends on: the goal is unticked too
await clickSel('[aria-label="Apply: + Vegetables"]'); await sleep(400);
ok(/Apply 2 of 4/.test(await text()), `unticking Vegetables also unticks the goal that names it (${(await text()).match(/Apply \d+ of \d+/)?.[0]})`);
await clickSel('[aria-label="Apply: + Vegetables"]'); await sleep(400);
ok(/Apply 4 of 4/.test(await text()), 'ticking Vegetables again brings the goal back: all 4');
await ev(`[...document.querySelectorAll('button')].find(b=>/^\\s*Apply \\d+ of/.test(b.textContent))?.click()`); await sleep(2500);
const after = await J(`return { veg: s.habitDefs.find(h=>h.name==='Vegetables'), water: s.habitDefs.find(h=>h.name==='Water').target, goal: s.goalSets.find(g=>g.id==='phase:'+${JSON.stringify(hyp)}), trip: s.mealPlans.find(m=>m.id==='global:trip') }`);
ok(after.veg?.target === 3 && after.water === 9, `habits applied: ${JSON.stringify([after.veg?.target, after.water])}`);
ok(after.goal?.habitTargets?.[after.veg?.id] === 4 && after.goal?.habitTargets?.[pr] === 170 && after.goal?.weight?.kgPerWeek === 0.4 && after.goal?.note === 'Protein at every meal', `goal merged into the phase's set: ${JSON.stringify(after.goal)}`);
ok(after.trip?.meals?.[0]?.name === 'Crag lunch', 'trip meal plan added');
// close the coach (whatever screen it ended on) and undo
await ev(`document.querySelector('[role=dialog][aria-label="AI Coach"] [aria-label="Close"]')?.click()`); await sleep(800);
const entriesBefore = (await entries()).length;
await S(`await s.undoPlanChange(); return 1`); await sleep(1200);
const undone = await J(`return { veg: !!s.habitDefs.find(h=>h.name==='Vegetables'), water: s.habitDefs.find(h=>h.name==='Water').target, trip: !!s.mealPlans.find(m=>m.id==='global:trip'), note: s.goalSets.find(g=>g.id==='phase:'+${JSON.stringify(hyp)})?.note }`);
ok(!undone.veg && undone.water === 10 && !undone.trip && undone.note === undefined, `undo restores habits, goals and meal plans: ${JSON.stringify(undone)}`);
ok((await entries()).length === entriesBefore, 'undo keeps every logged day');

// --- 14. Plan coach prompt carries it too ---
const coachPrompt = await S(`const mod=await import(performance.getEntriesByType('resource').map(r=>r.name).filter(n=>/ai\\/coachPrompt\\.ts/.test(n)).pop()||'/src/lib/ai/coachPrompt.ts'); return mod.buildCoachPromptFor(s,{mode:'generate',targetWeekIds:[s.currentWeekId],goal:'next block',history:s.aiHistory})`);
ok(coachPrompt.includes('- My Habits, Goals and Food:') && coachPrompt.includes('"bodyGoals"'), 'the plan coach prompt has the habits block and the nutrition contract');
await S(`s.setAiSharing('nutrition', false); return 1`); await sleep(300);
const coachOff = await S(`const mod=await import(performance.getEntriesByType('resource').map(r=>r.name).filter(n=>/ai\\/coachPrompt\\.ts/.test(n)).pop()||'/src/lib/ai/coachPrompt.ts'); return mod.buildCoachPromptFor(s,{mode:'generate',targetWeekIds:[s.currentWeekId],goal:'next block',history:s.aiHistory})`);
ok(!coachOff.includes('MY HABITS') && !coachOff.includes('"bodyGoals"'), 'with sharing off, neither the block nor the contract part');
await S(`s.setAiSharing('nutrition', true); return 1`);

// --- 15. Settings pages open ---
await app.go('settings', 1000);
await app.click('Habits & food', 600);
t = await text();
ok(t.includes('Habits') && t.includes('Goals') && t.includes('Meal plans'), 'Settings has the Habits & food section');
await app.click('Daily habits', 300); // search entry may not be visible; ignore
await ev(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith('Goals'))?.click()`); await sleep(600);
ok((await text()).includes('Goals for'), 'the Goals page opens');
console.log(await app.shot('e2e-8-settings-goals'));

// --- 16. No habits, no chip (2.14) ---
await S(`await s.saveHabitDefs([]); return 1`); await app.go('home', 1200);
ok(!(await clickLabelStarts('Habits:')), 'with no habits left, Check in has no Habits chip');

console.log('errors:', app.errors.length ? app.errors : 'none');
console.log(`\n${passes} passed, ${fails.length} failed`);
if (fails.length) console.log(fails.map((f) => ' - ' + f).join('\n'));
app.close();
process.exit(0);
