// Plan and navigation (UX overhaul, stage 3): the Weeks | Calendar switch and the Phases button, and the screen's one +
// with the menu a hold opens (real touch events).
//   npx vite --port 5199 &   then   node scripts/headless/plan-nav-e2e.mjs
import { openApp } from './app.mjs';
const app = await openApp({ example: true, theme: 'light', scale: 1 });
const S = (b) => app.withState(b), ev = app.ev, sleep = (ms) => app.wait(ms);
const fails = []; let passes = 0;
const ok = (c, m) => { if (c) passes++; else { fails.push(m); console.log('FAIL:', m); } };
const has = (sel) => ev(`!!document.querySelector(${JSON.stringify(sel)})`);
const overflow = () => ev(`document.documentElement.scrollWidth > innerWidth + 1`);

// --- 3.1 the switch ---
for (const width of [360, 400]) {
  await app.resize(width, 860);
  await app.go('home'); await app.go('plan', 1500);
  ok(await has('[role=group][aria-label="Plan view"]'), `${width}: the Weeks | Calendar switch shows`);
  ok(!(await overflow()), `${width}: Plan does not scroll sideways`);
  ok(await ev(`[...document.querySelectorAll('[aria-label="Plan view"] button,[data-tour="plan-blocks"]')].every(b=>b.scrollWidth<=b.clientWidth+1 && b.getBoundingClientRect().height>=40 && b.getBoundingClientRect().right<=innerWidth)`), `${width}: switch and Phases are whole and at least 40 px tall`);
}
await app.click('Calendar');
ok(await has('[role=radiogroup][aria-label="Calendar view"]'), 'Calendar shows the calendar');
ok(await ev(`[...document.querySelectorAll('[aria-label="Plan view"] button')].find(b=>b.textContent.trim()==='Calendar').getAttribute('aria-pressed')`) === 'true', 'the switch marks Calendar');
await app.click('Weeks');
ok(!(await has('[role=radiogroup][aria-label="Calendar view"]')), 'Weeks goes back to the weeks');
await app.click('Phases', 1200);
ok(await has('[data-phase-planner]'), 'Phases opens the Phases page');
await app.click('Back', 700);

// --- 3.2 one +, and its menu ---
await app.resize(400, 860);
await app.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
const touch = (type, x, y) => app.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
const center = async (sel) => { const r = await app.rect(sel); return r && { x: r.x + r.w / 2, y: r.y + r.h / 2 }; };
const PLUS = 'nav [data-tour="nav-add"]', MENU = '[role=dialog][aria-label="Add"]';
const tap = async (sel, ms = 700) => { const c = await center(sel); await touch('touchStart', c.x, c.y); await sleep(60); await touch('touchEnd'); await sleep(ms); };
const hold = async (c, ms = 700) => { await touch('touchStart', c.x, c.y); await sleep(ms); };
const view = () => S('return s.view');
const editorOpen = () => ev(`[...document.querySelectorAll('[role=dialog]')].some(d=>/New Session/.test(d.textContent+[...d.querySelectorAll('input')].map(i=>i.value).join()))`);
const closeTop = async () => { await ev(`(()=>{const e=new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}); document.dispatchEvent(e)})()`); await sleep(700); };

ok(await ev(`[...document.querySelectorAll('button')].filter(b=>/^Add a session/.test(b.getAttribute('aria-label')||'')).length`) === 1, 'Weeks: exactly one + on the screen');
await app.click('Calendar');
ok(await ev(`[...document.querySelectorAll('button')].filter(b=>/^Add a session/.test(b.getAttribute('aria-label')||'') && b.querySelector('svg')).length`) === 1, 'Calendar: exactly one + on the screen');
await app.click('Weeks');
// a tap on Plan adds to the day picked in the strip
await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>/^(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day: (?!add)/.test(b.getAttribute('aria-label')||'')); window.__day=b.getAttribute('aria-label').split(':')[0]; b.click()})()`); await sleep(600);
ok(await ev(`document.querySelector(${JSON.stringify(PLUS)}).getAttribute('aria-label')===('Add a session on '+window.__day)`), 'the + names the picked day');
await tap(PLUS, 1200);
ok(await editorOpen(), 'a tap on Plan opens a new session');
ok(!(await has(MENU)), 'a tap does not open the menu');
await closeTop();
// hold: the menu opens above the button and stays when the finger lifts on it
for (const width of [360, 400]) {
  await app.resize(width, 860); await sleep(400);
  const c = await center(PLUS);
  await hold(c); ok(await has(MENU), `${width}: a hold opens the menu`);
  await touch('touchEnd'); await sleep(900);
  ok(await has(MENU), `${width}: it stays open after lifting on the button`);
  ok(await ev(`[...document.querySelectorAll('[data-plus-row]')].map(b=>b.dataset.plusRow).join()`) === 'timer,test,plan,log', `${width}: timer, test, plan, log`);
  ok(await ev(`(()=>{const p=document.querySelector('[data-plus-row]').parentElement.getBoundingClientRect(), b=document.querySelector(${JSON.stringify(PLUS)}).getBoundingClientRect(); return p.left>=8&&p.right<=innerWidth-8&&p.bottom<=b.top&&p.top>0})()`), `${width}: the menu is inside the screen, above the button`);
  await touch('touchStart', 30, 200); await sleep(50); await touch('touchEnd'); await sleep(600);
  ok(!(await has(MENU)) && (await view()) === 'plan', `${width}: a tap outside closes it and stays on Plan`);
}
// a short press and a press that moves away do nothing of the sort
{ const c = await center(PLUS); await touch('touchStart', c.x, c.y); await sleep(200); await touch('touchMove', c.x, c.y - 60); await sleep(600); ok(!(await has(MENU)), 'a finger that moves off before the hold opens nothing'); await touch('touchEnd'); await sleep(400); }
// tap a row
{ const c = await center(PLUS); await hold(c); await touch('touchEnd'); await sleep(900); await tap('[data-plus-row=test]', 1000);
  ok(await ev(`[...document.querySelectorAll('[role=dialog]')].some(d=>/Record a test/.test(d.textContent))`), 'Record a test opens its sheet'); await closeTop(); }
// slide to a row without lifting
{ const c = await center(PLUS); await hold(c); const r = await center('[data-plus-row=timer]');
  await touch('touchMove', r.x, (r.y + c.y) / 2); await touch('touchMove', r.x, r.y); await sleep(100);
  ok(await ev(`document.querySelector('[data-plus-row=timer]').className.split(' ').includes('bg-surface-elevated')`), 'the row under the finger lights up');
  await touch('touchEnd'); await sleep(1000);
  ok(!(await has(MENU)) && await ev(`[...document.querySelectorAll('[role=dialog]')].some(d=>/Timer/.test(d.textContent))`), 'lifting on Timer opens the timer'); await closeTop(); }
// from Home: a tap is Log, the menu can add to the plan
await app.go('home');
ok(await ev(`document.querySelector(${JSON.stringify(PLUS)}).getAttribute('aria-label')`) === 'Log', 'on Home the + is Log');
{ const c = await center(PLUS); await hold(c); await touch('touchEnd'); await sleep(900); await tap('[data-plus-row=plan]', 1200);
  ok(await editorOpen(), 'Add to the plan works away from Plan'); await closeTop(); }
await tap(PLUS, 900); ok((await view()) === 'add', 'a tap on Home opens Log');
ok(!(await ev(`/Plan a session/.test(document.body.innerText)`)), 'the Log tab no longer plans');
// wide: a rail without a menu button, and the floating + with the same menu
await app.resize(1100, 800); await app.go('plan', 1500);
ok(!(await ev(`!!document.querySelector('[data-tour="nav-menu"]')`)), 'wide: no hamburger');
{ const c = await center('[data-tour="fab-add"]'); await hold(c); await touch('touchEnd'); await sleep(900);
  ok(await ev(`(()=>{const p=document.querySelector('[data-plus-row]')?.parentElement.getBoundingClientRect(); return !!p&&p.right<=innerWidth-8})()`), 'wide: the floating + opens the menu inside the screen'); await closeTop(); ok(!(await has(MENU)), 'Escape closes the menu'); }
// a running session takes the bar's middle: Plan still has its +
await app.resize(400, 860); await app.go('plan', 900);
ok(!!(await app.startLiveSession()), 'a session runs'); await S('s.sessionStore.closeModal?.()'); await sleep(900);
ok(await has('[data-tour="fab-add"]'), 'with a session running, Plan keeps a +');
await app.go('home'); ok(!(await has('[data-tour="fab-add"]')), 'and Home has none');

// --- 3.3 goals: bars in Plan, added and edited on the Phases page ---
await S('s.discardSession()').catch(() => {}); await sleep(600);
await S(`const { weekDayIsos } = await import('/src/lib/dateUtils.ts'); const d = weekDayIsos(s.currentWeekId); for (const g of [...s.goals]) await s.planningStore.deleteGoal(g.id);
  await s.saveGoal({ id: 'e2e-trip', kind: 'trip', name: 'Trip with a long name', date: d[2], endDate: d[6], projects: [] });
  await s.saveGoal({ id: 'e2e-comp', kind: 'competition', name: 'City Comp', date: d[3] }); s.selectedWeekId = s.currentWeekId`);
for (const width of [360, 400]) {
  await app.resize(width, 860); await app.go('home'); await app.go('plan', 1400); await app.click('Weeks');
  ok(await ev(`document.querySelectorAll('[data-goal-bars] button').length`) >= 2, `${width}: a bar per goal under the day strip`);
  ok(await ev(`(()=>{const b=document.querySelector('[data-goal-bars] [aria-label*="Trip with a long name"]').getBoundingClientRect(); const c=[...document.querySelectorAll('button')].filter(x=>/^(Wednes|Sun)day:/.test(x.getAttribute('aria-label')||'')).map(x=>x.getBoundingClientRect()); return Math.abs(b.left-c[0].left)<2&&Math.abs(b.right-c[1].right)<2&&b.top>=c[0].bottom-10})()`), `${width}: the trip's bar spans Wednesday to Sunday`);
  ok(!(await overflow()), `${width}: no sideways scroll with goals`);
}
ok(await ev(`!!document.querySelector('.week-cell[aria-label*="City Comp"] .bg-amber-400')`), 'the week grid marks the week');
ok(!(await ev(`/Add competition/.test(document.querySelector('main')?.innerText ?? document.body.innerText)`)), 'the Goals card has left Plan');
await ev(`document.querySelector('[data-goal-bars] [aria-label*="City Comp"]').click()`); await sleep(1500);
const inView = (id) => ev(`(()=>{const r=document.querySelector('[data-phase-planner] [data-goal="${id}"]')?.getBoundingClientRect(); return !!r&&r.top<innerHeight&&r.bottom>0})()`);
ok(await inView('e2e-comp') && await ev(`[...document.querySelectorAll('[data-goal="e2e-comp"] input')].some(i=>i.value==='City Comp')`), 'tapping a bar opens that goal on the Phases page');
await app.click('Back', 800);
await app.click('Calendar'); await ev(`[...document.querySelectorAll('[aria-label="Calendar view"] button')].find(b=>/Week/.test(b.textContent))?.click()`); await sleep(900);
ok(await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>/City Comp/.test(b.title||b.textContent)); b?.click(); return !!b})()`), 'the calendar draws the goal as a button'); await sleep(1300);
ok(await inView('e2e-comp'), 'and it opens the goal too'); await app.click('Back', 800); await app.click('Weeks');
await app.go('home', 1200);
ok(await ev(`/ · (today|tomorrow|in \\d+ days|day \\d+ of \\d+)$/i.test(document.querySelector('[data-home-row=competition]')?.innerText.trim() ?? '')`), 'Home counts down in the Next goal row');

// --- 3.4 done on another day: on the day it happened, with a faint line where it was planned ---
// Board: planned Monday, done Wednesday. Hangs: planned for last week's Friday, done this Tuesday.
await S(`const { weekDayIsos, decrementWeekId } = await import('/src/lib/dateUtils.ts'); const w = s.currentWeekId, prev = decrementWeekId(w), d = weekDayIsos(w);
  const base = { status: 'completed', exercises: [], loadFactor: 111, actualDuration: 60, plannedDuration: 60, startTime: '18:00' };
  await s.saveWorkoutQuiet({ ...base, id: 'e2e-board', weekId: w, dayOfWeek: 'Monday', notes: 'Moved board', date: d[2] + 'T18:00:00' });
  await s.saveWorkoutQuiet({ ...base, id: 'e2e-hangs', weekId: prev, dayOfWeek: 'Friday', notes: 'Late hangs', date: d[1] + 'T18:00:00' });
  s.selectedWeekId = w`);
const dayOf = (id) => ev(`document.querySelector('[data-session-id="${id}"]')?.closest('[id^=plan-day-]')?.id`);
for (const width of [360, 400]) {
  await app.resize(width, 860); await app.go('home'); await app.go('plan', 1300); await app.click('Weeks'); await S('s.selectedWeekId = s.currentWeekId'); await sleep(500);
  ok((await dayOf('e2e-board')) === 'plan-day-Wednesday', `${width}: the done session is on the day it happened`);
  ok(await ev(`(()=>{const b=document.querySelector('#plan-day-Monday [data-moved="e2e-board"]'); return !!b&&/Moved board\\s*· moved to Wed$/.test(b.textContent.trim())&&b.lastElementChild.getBoundingClientRect().right<=b.getBoundingClientRect().right+1})()`), `${width}: its planned day says "moved to Wed"`);
  ok(!(await overflow()), `${width}: no sideways scroll`);
}
ok((await dayOf('e2e-hangs')) === 'plan-day-Tuesday', 'a session of last week done this week counts here');
ok(await S(`const { decrementWeekId } = await import('/src/lib/dateUtils.ts'); return !s.getWorkoutsForWeek(decrementWeekId(s.currentWeekId)).some(w=>w.id==='e2e-hangs')`), 'and no longer in the week it was planned for');
await S(`const { decrementWeekId } = await import('/src/lib/dateUtils.ts'); s.selectedWeekId = decrementWeekId(s.currentWeekId)`); await sleep(600);
ok(await ev(`/moved to Tue/.test(document.querySelector('#plan-day-Friday [data-moved="e2e-hangs"]')?.textContent??'')`), "last week's Friday says where it went");
await ev(`document.querySelector('[data-moved="e2e-hangs"]').click()`); await sleep(700);
ok(await S('return s.selectedWeekId === s.currentWeekId') && await ev(`(()=>{const r=document.querySelector('[data-session-id="e2e-hangs"]')?.getBoundingClientRect(); return !!r&&r.top>0&&r.bottom<innerHeight})()`), 'a tap goes to the session in its own week');
await app.click('Calendar');
for (const grid of [false, true]) {
  await S(`s.setTunable('plan.weekListOnPhone', ${!grid}); s.setTunable('plan.weekAgenda', false)`); await sleep(900);
  const what = grid ? 'hour grid' : 'list';
  ok(await ev(`document.querySelectorAll('[data-moved="e2e-board"]').length`) === 1 && await ev(`document.querySelectorAll('[data-session-id="e2e-board"]').length`) === 1, `calendar ${what}: one session, one outline where it was planned`);
  await ev(`document.querySelector('[data-moved="e2e-board"]').click()`); await sleep(500);
  ok(await ev(`document.querySelector('[data-session-id="e2e-board"]')?.classList.contains('plan-flash')`), `calendar ${what}: a tap flashes the real one`);
}
await S(`s.setTunable('plan.weekListOnPhone', true)`); await app.click('Weeks');

// --- 3.5 a session planned again and again and never done ---
await S(`const { decrementWeekId, weekDayIsos } = await import('/src/lib/dateUtils.ts'); const phase = s.getDominantBlockForWeek(s.currentWeekId).phaseId;
  const { storage } = await import('/src/lib/storage/index.ts');
  await storage.saveTemplates({ ...JSON.parse(JSON.stringify(s.templates)), [phase]: [...JSON.parse(JSON.stringify(s.templates[phase])), { id: 'e2e-campus', name: 'Campus ladders', dayOfWeek: 'Sunday', exercises: [] }] });
  let w = s.currentWeekId; for (let i = 0; i < 5; i++) { w = decrementWeekId(w); await storage.saveWorkout({ id: 'e2e-c' + i, status: 'planned', date: null, weekId: w, dayOfWeek: 'Sunday', notes: 'Campus ladders', loadFactor: 0, exercises: [] }); }
  const next = (await import('/src/lib/dateUtils.ts')).incrementWeekId(s.currentWeekId);
  await storage.saveWorkout({ id: 'e2e-next', status: 'planned', date: null, weekId: next, dayOfWeek: 'Sunday', notes: 'Campus ladders', loadFactor: 0, exercises: [] });
  await s.refresh(); s.selectedWeekId = s.currentWeekId`);
await app.go('home'); await app.go('plan', 1200); await S('s.selectedWeekId = s.currentWeekId'); await sleep(500);
const line = () => ev(`document.querySelector('[data-never-done]')?.innerText.replace(/\\s+/g,' ').trim() ?? ''`);
const openLine = async () => { await ev(`document.querySelector('[data-never-done]').click()`); await sleep(600); };
ok((await line())?.startsWith('Campus ladders · not done the last 5 times'), 'one line above the sessions says what is never done');
await S(`const { decrementWeekId } = await import('/src/lib/dateUtils.ts'); s.selectedWeekId = decrementWeekId(s.currentWeekId)`); await sleep(500);
ok((await line()) === '', 'not on a past week');
await S('s.selectedWeekId = s.currentWeekId'); await sleep(500);
await openLine(); await app.click('Move it to another day'); await app.shot('never-done-move'); await app.click('Saturday', 900);
const nextDay = () => S(`return s.workouts.find(w=>w.id==='e2e-next')?.dayOfWeek ?? ''`);
const tplDay = () => S(`return Object.values(s.templates).flat().find(t=>t.id==='e2e-campus')?.dayOfWeek ?? ''`);
ok((await nextDay()) === 'Saturday' && (await tplDay()) === 'Saturday', 'Move changes the phase and the saved session ahead');
await app.click('Undo', 900);
ok((await nextDay()) === 'Sunday' && (await tplDay()) === 'Sunday', 'Undo puts both back');
await openLine(); await app.click('Drop it from the plan', 900);
ok((await nextDay()) === '' && (await tplDay()) === '' && (await line()) === '', 'Drop takes it out of the plan, and the line goes');
ok(await S(`return s.workouts.filter(w=>w.id.startsWith('e2e-c')).length`) === 5, 'what was planned before stays');
await app.click('Undo', 900);
ok((await nextDay()) === 'Sunday' && (await tplDay()) === 'Sunday' && !!(await line()), 'Undo brings it back');
for (const width of [360, 400]) { await app.resize(width, 860); ok(!(await overflow()), `${width}: the line does not widen the page`); }
await openLine(); await app.shot('never-done'); await app.click('Keep as it is', 600);
ok((await line()) === '', 'Keep as it is: quiet');

ok(app.errors.filter((e) => e.startsWith('EXC')).length === 0, `no page errors ${app.errors.filter((e) => e.startsWith('EXC')).join(' | ')}`);
console.log(`${passes} passed, ${fails.length} failed`);
app.close();
process.exit(fails.length ? 1 : 0);
