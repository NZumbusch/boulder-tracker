// End-to-end check of Home as a Today hub (stage 4): the cards, the Check in chips, every row's sheet, Settings → Home
// and what an older stored layout becomes. Example data, then a fresh install.
//   npx vite --port 5199 &   then   node scripts/headless/home-e2e.mjs [light|dark] [width]
import { openApp } from './app.mjs';
const theme = process.argv[2] || 'light';
const width = Number(process.argv[3] || 400);
const fails = []; let passes = 0;
const ok = (cond, msg) => { if (cond) passes++; else { fails.push(msg); console.log('FAIL:', msg); } };
let app = await openApp({ example: true, theme, width, height: 800, scale: 1 });
const J = async (body) => JSON.parse(await app.withState(`return JSON.stringify((()=>{${body}})() ?? null)`));
const sheets = () => app.ev(`document.querySelectorAll('[role=dialog]').length`);
const sheetText = () => app.ev(`([...document.querySelectorAll('[role=dialog]')].pop()?.innerText||'')`);
const press = async (sel, ms = 700) => { const f = await app.ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); e?.scrollIntoView({block:'center'}); e?.click(); return !!e})()`); await app.wait(ms); return f; };
const escape = async () => { for (const type of ['keyDown', 'keyUp']) await app.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await app.wait(600); };
const parts = () => app.ev(`[...document.querySelectorAll('[data-tour^="home-"],[data-home-row]')].filter(e=>e.offsetHeight>0).map(e=>e.dataset.homeRow||e.dataset.tour).join(',')`);
const overflow = () => app.ev(`document.documentElement.scrollWidth - innerWidth`);
const junk = (t) => /undefined|NaN|\[object/.test(t);

// --- 1. What is there, in which order ---
await app.go('home');
ok((await parts()).startsWith('home-quicklog,home-today,home-readiness,home-checkIn,home-thisWeek'), `Today, readiness, Check in, This week in order: ${await parts()}`);
ok(!junk(await app.ev('document.body.innerText')), 'no undefined or NaN on Home');
ok((await overflow()) <= 0, 'no sideways scrolling');

// --- 2. Readiness: the line says a number, the sheet holds the rest ---
ok(/\d/.test(await app.ev(`document.querySelector('[data-tour="home-readiness"]').innerText`)), 'the readiness line has its number');
await app.ev(`(document.querySelector('[data-tour="home-readiness"]').closest('button') || document.querySelector('[data-tour="home-readiness"] button') || document.querySelector('[data-tour="home-readiness"]')).click()`); await app.wait(700);
ok((await sheets()) === 1, 'a tap on the line opens the readiness sheet');
const r = await sheetText();
ok(/fatigue/i.test(r) && /sleep/i.test(r) && /HRV/i.test(r), 'it has the fatigue bars and the metrics');
await escape();
ok((await sheets()) === 0, 'Escape closes it');

// --- 3. Check in ---
const painBtn = `[data-testid="check-in"] button[aria-label*="How is it today"]`;
const before = await J(`return s.painLogs.length`);
ok(await press(painBtn), 'an open issue has a chip that asks');
ok(await app.ev(`!!document.querySelector('[data-testid="pain-popover"]')`), 'a tap opens the popover');
await escape();
ok(!(await app.ev(`!!document.querySelector('[data-testid="pain-popover"]')`)), 'Escape closes the popover');
await press(painBtn);
ok(await app.click('Better', 900), 'answering with one tap');
ok((await J(`return s.painLogs.length`)) === before + 1, 'saves one check-in');
ok(!(await app.ev(`!!document.querySelector('${painBtn}')`)) && await app.ev(`!!document.querySelector('[data-testid="check-in"] button[aria-label*="Checked in today"]')`), 'and ticks the chip');
ok(await app.click('Undo', 900), 'with an undo');
ok((await J(`return s.painLogs.length`)) === before, 'which takes the check-in back');
ok(await press(`[data-testid="check-in"] button[aria-label^="Habits:"]`), 'habits are one chip');
ok((await sheets()) === 1 && /Creatine/.test(await sheetText()), 'that opens today\'s habits');
await escape();
ok(await press(`[data-testid="check-in"] button[aria-label*="odyweight"]`), 'the weight chip');
ok((await sheets()) === 1, 'opens the bodyweight sheet');
await escape(); if (await sheets()) await escape();

// --- 4. This week: the same numbers as the metrics layer, the mix behind the title ---
const week = await J(`const f = s.weekFacts(s.currentWeekId); return [f.counts.done, f.counts.total]`);
const card = await app.ev(`document.querySelector('[data-tour="home-thisWeek"]').innerText.replace(/\\s+/g,' ')`);
ok(week[1] > 0 && card.includes(`${week[0]} of ${week[1]} done`), `the card says the week's ${week.join(' of ')}: ${card}`);
await press('[data-tour="home-thisWeek"] button');
ok((await sheets()) === 1 && /mix/i.test(await sheetText()), 'the title opens the training mix');
await escape();

// --- 5. Every row opens its sheet and closes again ---
const rows = (await app.ev(`[...document.querySelectorAll('[data-home-row]')].map(e=>e.dataset.homeRow).join(',')`)).split(',');
ok(rows.length >= 6, `the rows: ${rows}`);
for (const id of rows) {
  await press(`[data-home-row="${id}"]`, 800);
  ok((await sheets()) === 1, `${id} opens a sheet`);
  const t = await sheetText();
  ok(t.length > 20 && !junk(t), `${id}'s sheet has something to read`);
  ok((await overflow()) <= 0, `${id}'s sheet does not scroll the page sideways`);
  await escape();
  ok((await sheets()) === 0, `${id} closes again`);
}

// --- 5b. Needs a look: with more than three things, three and "N more" (weekly review due, a run of pain issues) ---
await app.withState(`const day = (n) => new Date(Date.parse(s.todayIso) - n * 864e5).toISOString().slice(0, 10); s.setTunable('checkin.day', 1);
  const ids = ['a','b','c','d'];
  s.metricsStore.painIssues = ids.map((id) => ({ id, bodyPart: 'Spot ' + id, startDate: day(9) }));
  s.metricsStore.painLogs = ids.map((id, i) => ({ id: 'l' + id, issueId: id, date: day(1), weekId: s.currentWeekId, bodyPart: 'Spot ' + id, severity: 7 - i }))`);
await app.go('plan'); await app.go('home');
const look = '[data-testid="needs-a-look"]';
const shown = await app.ev(`document.querySelector('${look} .divide-y')?.children.length ?? 0`);
const more = Number((await app.ev(`[...document.querySelectorAll('${look} button')].map(b=>b.textContent.trim()).find(t=>/^\\d+ more$/.test(t)) ?? ''`)).split(' ')[0]);
ok(shown === 3, `Needs a look shows three: ${shown}`);
ok(more >= 1, `and says how many more: ${more}`);
await app.click(`${more} more`, 800);
ok((await app.ev(`[...document.querySelectorAll('[role=dialog]')].pop()?.querySelector('.divide-y')?.children.length ?? 0`)) === 3 + more, 'the sheet has all of them');
await escape();

// --- 6. Settings → Home ---
await app.withState(`s.navigate('settings'); s.uiStore.settingsPageRequest = 'home'`); await app.wait(1200);
const settings = await app.ev('document.body.innerText');
ok(/Check in/.test(settings) && /Weather & crags/.test(settings), 'the cards and the rows are listed');
ok(!/Simple Home|Fatigue card|list lengths|Home lists/i.test(settings), 'the old per-card settings are gone');
ok((await app.ev(`document.querySelectorAll('[aria-label^="Drag to reorder"]').length`)) >= 7, 'rows have a drag handle');
await app.withState(`s.setHomeSectionVisible('checkIn', false); s.setHomeSectionVisible('progress', false); s.setHomeSectionOrder(['weather','competition','weekRecap','trainingBlock','progress','recentActivity','timer'])`);
await app.go('home');
const custom = await parts();
ok(!/checkIn|progress/.test(custom), `switched off parts are gone: ${custom}`);
ok(custom.includes('weather,competition,weekRecap,trainingBlock,recentActivity'), 'the rows follow the chosen order');
ok(custom.indexOf('home-thisWeek') < custom.indexOf('weather'), 'the cards stay above the rows');
const page = app.errors.slice();

// --- 7. An older stored layout, and a new user (both on a fresh install) ---
app.close();
app = await openApp({ theme, width, height: 800, scale: 1 });
await app.skipWelcome(); await app.go('plan'); await app.go('home');
ok(/Get started/i.test(await app.ev('document.body.innerText')), 'a new user gets Get started');
const fresh = await parts();
ok(!/home-readiness|home-checkIn|home-alerts|progress|recentActivity|weekRecap/.test(fresh), `and no part that could only say "nothing yet": ${fresh}`);
ok(!junk(await app.ev('document.body.innerText')), 'no undefined or NaN without data');
await app.ev(`(()=>{const k='boulder_tracker_preferences'; const p=JSON.parse(localStorage.getItem(k)); p.homeSections=['checklist','readiness','alerts','today','timer','weather','metrics','habits','fatigue','thisWeek','weekRecap','trainingBlock','competition','progress','recentActivity','crags'].map(id=>({id,visible:!['thisWeek','competition'].includes(id)})); p.homeCollapsed=['today','metrics']; p.simpleHome=false; p.homeDetails={'today.time':false}; localStorage.setItem(k, JSON.stringify(p));})()`);
await app.send('Page.reload'); await app.wait(5000); await app.go('home');
const old = await J(`return s.homeSections.map(x=>(x.visible?'':'-')+x.id).join(',')`);
ok(old === 'checkIn,-thisWeek,timer,weather,weekRecap,trainingBlock,-competition,progress,recentActivity', `an older layout keeps its order and what was hidden: ${old}`);
ok(!/home-thisWeek|competition/.test(await parts()), 'and Home shows it so');

ok([...page, ...app.errors].length === 0, `no page errors: ${[...page, ...app.errors].slice(0, 3)}`);
console.log(`home-e2e ${theme} ${width}: ${passes} passed, ${fails.length} failed`);
app.close();
process.exit(fails.length ? 1 : 0);
