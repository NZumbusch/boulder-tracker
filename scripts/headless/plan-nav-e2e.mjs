// Plan and navigation (UX overhaul, stage 3): the Weeks | Calendar switch and the Phases button fit and work.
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
// --- end of 3.1 ---

ok(app.errors.filter((e) => e.startsWith('EXC')).length === 0, `no page errors ${app.errors.filter((e) => e.startsWith('EXC')).join(' | ')}`);
console.log(`${passes} passed, ${fails.length} failed`);
app.close();
process.exit(fails.length ? 1 : 0);
