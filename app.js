'use strict';
/* Plates: screens and actions. vault.js encrypts what is kept on the device, sync.js saves it to a private GitHub repository. */
const GROUPS = [
  ['protein', 'Meat, fish, eggs, beans', '#c9402b'],
  ['veg', 'Vegetables', '#3b9450'],
  ['grains', 'Bread, rice, pasta', '#eeb02e'],
  ['fruit', 'Fruit', '#cf4b8b'],
  ['dairy', 'Milk, yogurt, cheese', '#86bce8'],
  ['treats', 'Sweets and fried food', '#80502f'],
];
const MEALS = ['Breakfast', 'Lunch', 'Snack', 'Dinner'];
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const pad = n => String(n).padStart(2, '0');
const key = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const shift = (k, n) => { const d = parse(k); d.setDate(d.getDate() + n); return key(d); };
const today = () => key(new Date());
const clock = () => { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const mins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const fmt = (k, o) => parse(k).toLocaleDateString('en-GB', o);
const monday = k => shift(k, -((parse(k).getDay() + 6) % 7));
const mealAt = t => { const h = +t.slice(0, 2); return h >= 4 && h < 11 ? 'Breakfast' : h >= 11 && h < 16 ? 'Lunch' : h >= 16 && h < 19 ? 'Snack' : 'Dinner'; };
const norm = s => s.trim().toLowerCase();
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const newId = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);

/* ---------- storage ---------- */
let meals = [], days = {}, graves = new Map(), login = null;
let prefs = { numbers: false, water: true, kcalTarget: 0, proteinTarget: 0, lastBackup: '', updated: 0 };
let state = { shas: {}, dirty: {}, trash: [], lastSync: 0 };
const DATE = /^\d{4}-\d\d-\d\d$/, TIME = /^([01]\d|2[0-3]):[0-5]\d$/, ID = /^[\w-]{1,64}$/;
const amount = v => v === '' || v == null ? '' : Math.max(0, +v || 0);
/* Check anything that comes from a file before using it. In JSON files "photo" is a path, in backups it is the picture. */
const cleanMeal = m => m && ID.test(m.id) && typeof m.name === 'string' && DATE.test(m.date) && TIME.test(m.time) ? {
  id: m.id, name: m.name.slice(0, 80), date: m.date, time: m.time, meal: MEALS.includes(m.meal) ? m.meal : mealAt(m.time),
  groups: Object.fromEntries(GROUPS.map(([g]) => [g, Math.min(3, Math.max(0, Math.round(+m.groups?.[g]) || 0))])),
  photo: /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(m.photo) ? m.photo : '', photoPath: /^photos\/[\w-]+\.jpg$/.test(m.photo) ? m.photo : '',
  note: String(m.note || '').slice(0, 200), kcal: amount(m.kcal), protein: amount(m.protein), updated: +m.updated || 0 } : null;
const cleanGrave = g => g && ID.test(g.id) && DATE.test(g.date) ? { id: g.id, date: g.date, deleted: true, updated: +g.updated || 0 } : null;
const cleanDay = d => d && DATE.test(d.date) ? { date: d.date, water: Math.min(20, Math.max(0, Math.round(+d.water) || 0)), updated: +d.updated || 0 } : null;
const cleanPrefs = p => ({ numbers: !!p.numbers, water: !!p.water, kcalTarget: +p.kcalTarget || 0, proteinTarget: +p.proteinTarget || 0, updated: +p.updated || 0 });

async function load() {
  meals = []; days = {}; graves = new Map();
  for (const [k, v] of await Vault.all()) {
    if (k === 'login') login = v; else if (k === 'p') Object.assign(prefs, v); else if (k === 's') Object.assign(state, v);
    else if (k[0] === 'd') days[v.date] = v; else if (k[0] === 'm') v.deleted ? graves.set(v.id, v) : meals.push(v);
  }
}
const saveState = () => Vault.put([['s', state]]);
async function touch(...what) { for (const w of what) state.dirty[w] = (state.dirty[w] || 0) + 1 + Math.random(); await saveState(); Sync.soon(); }
async function putMeal(m) {
  m.updated = Math.max(Date.now(), (graves.get(m.id)?.updated || 0) + 1);
  await Vault.put([['m:' + m.id, m]]);
  const was = meals.find(x => x.id === m.id); meals = meals.filter(x => x.id !== m.id); meals.push(m); graves.delete(m.id);
  await touch(m.date.slice(0, 7), ...(was ? [was.date.slice(0, 7)] : []));
}
async function dropMeal(id) {
  const m = meals.find(x => x.id === id); if (!m) return;
  const g = { id, date: m.date, deleted: true, updated: Math.max(Date.now(), m.updated + 1) };
  await Vault.put([['m:' + id, g]]); graves.set(id, g); meals = meals.filter(x => x.id !== id);
  if (m.photoPath) state.trash.push(m.photoPath);
  await touch(m.date.slice(0, 7));
}
async function undrop(m) {
  if (m.photoPath) { if (state.trash.includes(m.photoPath)) state.trash = state.trash.filter(p => p !== m.photoPath); else m.photoPath = ''; }
  await putMeal(m);
}
async function putDay(rec) { rec.updated = Date.now(); await Vault.put([['d:' + rec.date, rec]]); days[rec.date] = rec; await touch(rec.date.slice(0, 7)); }
async function savePrefs() { prefs.updated = Date.now(); await Vault.put([['p', prefs]]); await touch('settings'); }
const mealsOn = d => meals.filter(m => m.date === d).sort((a, b) => a.time.localeCompare(b.time));
const failed = e => { console.error(e); toast('That could not be saved. Your device may be out of storage.'); };

/* Distinct plates, newest version of each, with how often they were eaten */
function library() {
  const map = new Map();
  for (const m of [...meals].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))) {
    const k = norm(m.name), was = map.get(k);
    map.set(k, { last: m, count: (was ? was.count : 0) + 1 });
  }
  return [...map.values()];
}

/* ---------- drawing a plate ---------- */
let clip = 0;
function plate(groups, photo) {
  const parts = GROUPS.map(([id, , c]) => [groups?.[id] || 0, c]).filter(p => p[0]);
  const total = parts.reduce((a, p) => a + p[0], 0);
  const wedge = (r0) => {
    let a = -Math.PI / 2;
    return parts.map(([n, c]) => {
      if (parts.length === 1) return `<circle cx="50" cy="50" r="${r0}" fill="${c}"/>`;
      const b = a + n / total * 2 * Math.PI, p = t => `${(50 + r0 * Math.cos(t)).toFixed(2)} ${(50 + r0 * Math.sin(t)).toFixed(2)}`;
      const s = `<path d="M50 50L${p(a)}A${r0} ${r0} 0 ${b - a > Math.PI ? 1 : 0} 1 ${p(b)}Z" fill="${c}" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/>`;
      a = b; return s;
    }).join('');
  };
  let inner;
  if (photo) {
    const id = 'c' + ++clip;
    inner = (total ? wedge(40) : '') + `<clipPath id="${id}"><circle cx="50" cy="50" r="35"/></clipPath><circle cx="50" cy="50" r="36.5" fill="#fff"/><image href="${esc(photo)}" x="15" y="15" width="70" height="70" preserveAspectRatio="xMidYMid slice" clip-path="url(#${id})"/>`;
  } else inner = total ? wedge(33) : '<circle cx="50" cy="50" r="33" fill="#edf1fc"/>';
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="49" fill="#fff"/><circle cx="50" cy="50" r="47.6" fill="none" stroke="#1b3a94" stroke-width="1"/><circle cx="50" cy="50" r="${photo ? 41.5 : 36}" fill="none" stroke="#d5def5" stroke-width="1"/>${inner}</svg>`;
}
const arrow = d => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}"/></svg>`;

/* ---------- views ---------- */
let day = today(), week = monday(today()), landed = '', query = '';
const view = $('#view');
const sums = list => {
  const g = {}; for (const m of list) for (const [id] of GROUPS) g[id] = (g[id] || 0) + (m.groups?.[id] || 0);
  return g;
};
function mix(list) {
  const g = sums(list), used = GROUPS.filter(([id]) => g[id]), t = used.reduce((a, [id]) => a + g[id], 0);
  if (!t) return '<p class="hint">Mark what was on your plates to see the mix here.</p>';
  return `<div class="mix" aria-hidden="true">${used.map(([id, , c]) => `<i style="flex:${g[id]};background:${c}"></i>`).join('')}</div>
  <ul class="key">${used.map(([id, l, c]) => `<li><i class="dot" style="background:${c}"></i>${l}, <span class="num">${Math.round(g[id] / t * 100)}%</span></li>`).join('')}</ul>`;
}
const againRow = (p, sub) => `<li>${plate(p.last.groups)}<div class="who"><b dir="auto">${esc(p.last.name)}</b><small>${sub}</small></div><button class="btn" data-again="${esc(p.last.id)}" aria-label="Add ${esc(p.last.name)}">Add</button></li>`;

function viewToday() {
  const list = mealsOn(day), isToday = day === today();
  const name = isToday ? 'Today' : day === shift(today(), -1) ? 'Yesterday' : fmt(day, { weekday: 'long' });
  const near = mins(isToday ? clock() : '13:00');
  const usual = library().sort((a, b) => b.count - a.count || (b.last.date + b.last.time).localeCompare(a.last.date + a.last.time)).slice(0, 12)
    .map(p => { const d = Math.abs(mins(p.last.time) - near); return { ...p, gap: Math.min(d, 1440 - d) }; })
    .sort((a, b) => (isToday ? a.gap - b.gap : 0)).slice(0, 4);
  const tot = f => list.reduce((a, m) => a + (+m[f] || 0), 0);
  const line = (label, v, target, unit) => `<div><span>${label}</span><span class="num">${v}${target ? ` of ${target}` : ''} ${unit}</span></div>${target ? `<span class="bar"><i style="width:${Math.min(100, v / target * 100)}%"></i></span>` : ''}`;
  const cups = days[day]?.water || 0;
  view.innerHTML = `<section class="cloth">
    <div class="dayhead"><button class="step" data-day="-1" aria-label="Previous day">${arrow(-1)}</button>
      <div><h1>${name}</h1><p>${fmt(day, { day: 'numeric', month: 'long', year: 'numeric' })}</p></div>
      ${isToday ? '' : '<button class="quiet" data-day="0" style="color:#fff">Go to today</button>'}
      <button class="step" data-day="1" aria-label="Next day" ${isToday ? 'disabled' : ''}>${arrow(1)}</button></div>
    <ul class="table">${list.map(m => `<li><button class="setting ${m.id === landed ? 'landed' : ''}" data-edit="${esc(m.id)}">${plate(m.groups, m.photo)}<b dir="auto">${esc(m.name)}</b><span>${m.meal}, ${m.time}</span></button></li>`).join('')}
      <li><button class="setting add" data-new><svg viewBox="0 0 100 100" aria-hidden="true"><circle class="empty" cx="50" cy="50" r="48"/><path class="plus" d="M50 36v28M36 50h28"/></svg><b>${list.length ? 'Add a plate' : 'Add your first plate'}</b></button></li></ul>
  </section><div class="under"><div>
    <section class="pad"><h2>Eat it again</h2>${usual.length ? `<p class="hint">One tap adds it${isToday ? ' at the current time' : ' to this day'}.</p><ul class="again">${usual.map(p => againRow(p, `${p.last.meal}, eaten ${p.count === 1 ? 'once' : p.count + ' times'}`)).join('')}</ul>` : '<p class="hint">Plates you log show up here, so next time takes one tap.</p>'}</section></div><div>
    ${list.length ? `<section class="pad"><h2>On your plates</h2>${mix(list)}</section>` : ''}
    ${prefs.numbers ? `<section class="pad"><h2>Calories and protein</h2><div class="totals"><span>${line('Calories', tot('kcal'), prefs.kcalTarget, 'kcal')}</span><span>${line('Protein', tot('protein'), prefs.proteinTarget, 'g')}</span></div></section>` : ''}
    ${prefs.water ? `<section class="pad"><h2>Water</h2><p class="hint">${plural(cups, 'glass').replace('glasss', 'glasses')} so far. Tap a glass to fill or empty it.</p><div class="water">${Array.from({ length: Math.max(8, Math.min(20, cups + 1)) }, (_, i) => `<button class="glass" data-cup="${i + 1}" aria-pressed="${i < cups}" aria-label="Glass ${i + 1}"><svg viewBox="0 0 20 26" aria-hidden="true"><path class="fill" d="M3.2 8h13.6l-1.6 16H4.800z"/><path d="M2 2h16l-2.200 22H4.200z"/></svg></button>`).join('')}</div></section>` : ''}
  </div></div>`;
}

function viewWeek() {
  const ds = Array.from({ length: 7 }, (_, i) => shift(week, i)), list = meals.filter(m => m.date >= ds[0] && m.date <= ds[6]);
  const thisWeek = week === monday(today()), logged = ds.filter(d => list.some(m => m.date === d));
  const count = g => logged.filter(d => list.some(m => m.date === d && m.groups?.[g])).length;
  const avg = f => Math.round(list.reduce((a, m) => a + (+m[f] || 0), 0) / logged.length);
  const top = new Map(); list.forEach(m => { const k = norm(m.name); top.set(k, { n: (top.get(k)?.n || 0) + 1, name: m.name }); });
  const most = [...top.values()].sort((a, b) => b.n - a.n)[0];
  const water = logged.reduce((a, d) => a + (days[d]?.water || 0), 0);
  view.innerHTML = `<section class="cloth"><div class="dayhead"><button class="step" data-week="-1" aria-label="Previous week">${arrow(-1)}</button>
    <div><h1>${thisWeek ? 'This week' : 'Week of ' + fmt(week, { day: 'numeric', month: 'long' })}</h1><p>${fmt(ds[0], { day: 'numeric', month: 'short' })} to ${fmt(ds[6], { day: 'numeric', month: 'short', year: 'numeric' })}</p></div>
    <button class="step" data-week="1" aria-label="Next week" ${thisWeek ? 'disabled' : ''}>${arrow(1)}</button></div></section>
  <div class="solo"><section class="pad"><h2>When you ate</h2><p class="hint">Each plate sits at the hour you ate it. Tap one to open it.</p>
    <div class="week"><div class="hours" aria-hidden="true"><i></i><div>${['00:00', '06:00', '12:00', '18:00', '24:00'].map((h, i) => `<span style="left:${i * 25}%">${h}</span>`).join('')}</div></div>
    ${ds.map(d => `<div class="wday ${d === today() ? 'now' : ''}"><button data-goto="${d}" ${d > today() ? 'disabled' : ''} aria-label="Open ${fmt(d, { weekday: 'long', day: 'numeric', month: 'long' })}">${fmt(d, { weekday: 'short' })}<small>${fmt(d, { day: 'numeric' })}</small></button><div class="track">${list.filter(m => m.date === d).sort((a, b) => a.time.localeCompare(b.time)).map(m => `<button data-edit="${esc(m.id)}" style="left:clamp(1.15rem,${mins(m.time) / 14.4}%,calc(100% - 1.15rem))" aria-label="${esc(m.name)}, ${m.time}" title="${esc(m.name)}, ${m.time}">${plate(m.groups)}</button>`).join('')}</div></div>`).join('')}</div></section>
  ${list.length ? `<section class="pad"><h2>What was on your plates</h2>${mix(list)}</section>
  <section class="pad"><h2>The week in short</h2><ul class="facts">
    <li>Plates logged <b class="num">${list.length} over ${plural(logged.length, 'day')}</b></li>
    <li>Days with vegetables <b class="num">${count('veg')} of ${logged.length}</b></li>
    <li>Days with fruit <b class="num">${count('fruit')} of ${logged.length}</b></li>
    <li>Eaten most <b dir="auto">${esc(most.name)}${most.n > 1 ? `, ${most.n} times` : ''}</b></li>
    ${prefs.numbers ? `<li>Average per logged day <b class="num">${avg('kcal')} kcal, ${avg('protein')} g protein</b></li>` : ''}
    ${prefs.water ? `<li>Water per logged day <b class="num">${(water / logged.length).toFixed(1)} glasses</b></li>` : ''}</ul></section>`
    : '<section class="pad"><p>No plates logged this week. Open a day above to add one, even after the fact.</p></section>'}</div>`;
}

function plateList() {
  const q = norm(query), lib = library().filter(p => norm(p.last.name).includes(q)).sort((a, b) => a.last.name.localeCompare(b.last.name));
  return lib.length ? `<ul class="again">${lib.map(p => againRow(p, `Eaten ${p.count === 1 ? 'once' : p.count + ' times'}, last on ${fmt(p.last.date, { day: 'numeric', month: 'short', year: 'numeric' })}`)).join('')}</ul>`
    : `<p style="margin-top:1rem">${q ? 'No plate matches that. Try a shorter word.' : 'Every dish you log is kept here. Add your first plate from Today.'}</p>`;
}
function viewPlates() {
  view.innerHTML = `<section class="cloth"><h1>Your plates</h1><p style="color:var(--on-cloth-2)">${plural(library().length, 'different dish').replace('dishs', 'dishes')} so far. Add puts one on today's table.</p></section>
  <div class="solo"><section class="pad"><label class="field">Find a plate <input type="search" id="search" value="${esc(query)}" placeholder="Tagine, salad, couscous"></label><div id="found">${plateList()}</div></section></div>`;
}

function viewSettings() {
  view.innerHTML = `<section class="cloth"><h1>Settings</h1></section><div class="solo">
  <section class="pad"><h2>What to track</h2>
    <label class="switch"><input type="checkbox" data-pref="water" ${prefs.water ? 'checked' : ''}><span>Water<br><span class="hint">Count glasses on the Today page.</span></span></label>
    <label class="switch"><input type="checkbox" data-pref="numbers" ${prefs.numbers ? 'checked' : ''}><span>Calories and protein<br><span class="hint">Adds two optional fields to each plate. You enter the numbers yourself.</span></span></label>
    ${prefs.numbers ? `<div class="stack"><p class="hint">Daily targets are optional. Leave them empty to see totals only.</p><div class="row"><label class="field">Calories <input type="number" min="0" max="9999" inputmode="numeric" data-target="kcalTarget" value="${prefs.kcalTarget || ''}"></label><label class="field">Protein (g) <input type="number" min="0" max="999" inputmode="numeric" data-target="proteinTarget" value="${prefs.proteinTarget || ''}"></label></div></div>` : ''}</section>
  <section class="pad"><h2>Your data on GitHub</h2><div class="stack"><p>Saved as JSON in your private repository <a href="https://github.com/${esc(login.repo)}" target="_blank" rel="noopener">${esc(login.repo)}</a>.</p>
    <p class="hint" id="sync-line">${syncText()}</p>
    <div class="btns"><button class="btn primary" data-sync>Sync now</button><button class="btn" data-lock>Lock</button><button class="btn" data-signout>Sign out of this device</button></div>
    <form id="retoken"><label class="field">Replace the access token <input type="password" id="newtoken" autocomplete="off" placeholder="github_pat_..."></label><p class="hint" style="margin:.4rem 0 .7rem">Use this when the old one expires. <a href="${tokenLink()}" target="_blank" rel="noopener">Create a token on GitHub</a></p><button class="btn">Save token</button></form></div></section>
  <section class="pad"><h2>Backup file</h2><div class="stack"><p>A copy to keep yourself. The file is not encrypted, so store it somewhere private.</p>
    <p class="hint">Last backup: ${prefs.lastBackup ? fmt(prefs.lastBackup, { day: 'numeric', month: 'long', year: 'numeric' }) : 'never'}</p>
    <div class="btns"><button class="btn" data-backup>Save a backup</button><label class="btn" for="restore">Restore a backup</label><input class="vh" type="file" id="restore" accept=".json,application/json"><button class="btn" data-csv>Export as a spreadsheet (CSV)</button></div>
    <p class="hint">Restoring adds the saved plates to what is already here. Nothing is removed.</p></div></section>
  <section class="pad"><h2>Put it on your phone</h2><div class="stack"><p>iPhone: open this page in Safari, tap Share, then Add to Home Screen.</p><p>Android: open it in Chrome, tap the menu, then Add to Home screen.</p><p class="hint">Sign in from the Home Screen app, because on iPhone it keeps its own data.</p></div></section></div>`;
}

/* ---------- sync status ---------- */
let sync = 'busy';
const PROBLEMS = {
  401: 'GitHub no longer accepts your access token. It may have expired. Add a new one in Settings.',
  403: 'Your access token cannot write to the repository. Give it Contents: Read and write.',
  404: 'GitHub cannot find the repository with this token. Check the name, and that the token includes it.',
  429: 'GitHub asked the app to slow down. It will try again later.',
  public: 'Your data repository is public, so nothing is being saved to it. Make it private on GitHub.',
  broken: 'A data file on GitHub is not valid JSON, so syncing has stopped. Undo the last change to it on GitHub.',
};
const problem = s => PROBLEMS[s] || 'GitHub could not be reached properly. Try again in a few minutes.';
const syncText = () => sync === 'busy' ? 'Syncing now.' : sync === 'ok' ? `Everything is saved on GitHub. Last synced at ${new Date(state.lastSync).toTimeString().slice(0, 5)}.`
  : sync === 'offline' ? 'No connection. Your changes are safe on this device and will sync later.' : problem(sync);
function syncStatus(s) {
  sync = s; const quiet = ['busy', 'ok', 'offline', 429].includes(s), a = $('#alert');
  if (s !== 'busy') { a.hidden = quiet; a.textContent = quiet ? '' : problem(s); }
  const l = $('#sync-line'); if (l) l.textContent = syncText();
}
/* Redraw after another device's changes arrive, unless the person is in the middle of something */
let stale = false;
function changedElsewhere() {
  if (!login) return;
  if (ed.open || (view.contains(document.activeElement) && document.activeElement.tagName === 'INPUT')) { stale = true; return; }
  stale = false; render();
}

/* ---------- sign in ---------- */
const owner = location.hostname.endsWith('.github.io') ? location.hostname.split('.')[0] : '';
const tokenLink = () => `https://github.com/settings/personal-access-tokens/new?name=Plates&description=Meal+tracker&expires_in=365&contents=write${owner ? '&target_name=' + owner : ''}`;
const stay = '<label class="switch"><input type="checkbox" id="stay"><span>Keep this device unlocked<br><span class="hint">Skips the password here. Anyone who can use this device can then open your meals.</span></span></label>';
function gate(title, sub, body) { $('#nav').hidden = true; $('#alert').hidden = true; view.innerHTML = `<section class="cloth"><h1>${title}</h1><p style="color:var(--on-cloth-2)">${sub}</p></section><div class="solo"><section class="pad">${body}</section></div>`; }
function viewUnlock() {
  gate('Plates is locked', 'Enter your password to see your meals.', `<form id="unlock" class="stack"><input class="vh" type="text" autocomplete="username" value="plates" tabindex="-1" aria-hidden="true">
    <label class="field">Password <input type="password" id="pass" autocomplete="current-password" required></label><p class="error" id="gate-error" role="alert" hidden></p>${stay}<button class="btn primary">Unlock</button>
    <button type="button" class="quiet" data-forgot>Forgot your password?</button></form>`);
  $('#pass').focus();
}
function viewSetup() {
  gate('Plates', 'Sign in with your own private storage on GitHub.', `<form id="setup" class="stack">
    <ol class="steps"><li><b>Create a private repository</b><p>It holds your meals as JSON files. Only you can see it.</p><a class="btn" target="_blank" rel="noopener" href="https://github.com/new?name=plates-data&visibility=private&description=My+meals">Create plates-data</a><p class="hint">Already have one? Go to step 2.</p></li>
    <li><b>Create an access token</b><p>Under Repository access, choose Only select repositories and pick plates-data. Contents should say Read and write. Then generate it and copy it.</p><a class="btn" target="_blank" rel="noopener" href="${tokenLink()}">Create a token</a></li>
    <li><b>Sign in here</b>
      <label class="field">Repository <input id="repo" autocapitalize="none" autocomplete="off" spellcheck="false" value="${owner ? esc(owner) + '/plates-data' : ''}" placeholder="username/plates-data" required></label>
      <label class="field">Access token <input type="password" id="token" autocomplete="off" placeholder="github_pat_..." required></label>
      <input class="vh" type="text" autocomplete="username" value="plates" tabindex="-1" aria-hidden="true">
      <label class="field">Choose a password for this device <input type="password" id="pass" autocomplete="new-password" minlength="8" required></label><p class="hint">At least 8 characters. It encrypts your token and meals on this device and is never sent anywhere.</p>${stay}</li></ol>
    <p class="error" id="gate-error" role="alert" hidden></p><button class="btn primary">Sign in</button></form>`);
}
const gateError = t => { const e = $('#gate-error'); e.textContent = t; e.hidden = false; };
async function busy(form, label, job) {
  const b = form.querySelector('.primary'), was = b.textContent; b.disabled = true; b.textContent = label; $('#gate-error').hidden = true;
  try { await job(); } finally { b.disabled = false; b.textContent = was; }
}
/* Meals logged before sign-in existed were kept unencrypted. Bring them in, then remove that copy. */
async function oldMeals() {
  if (indexedDB.databases && !(await indexedDB.databases()).some(d => d.name === 'plates-tracker')) return null;
  const old = await new Promise((ok, no) => { const r = indexedDB.open('plates-tracker', 1); let fresh = false; r.onupgradeneeded = () => fresh = true; r.onsuccess = () => { if (fresh || !r.result.objectStoreNames.contains('meals')) { r.result.close(); ok(null); } else ok(r.result); }; r.onerror = () => no(r.error); });
  if (!old) return null;
  const get = s => new Promise((ok, no) => { const r = old.transaction(s).objectStore(s).getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const out = { meals: await get('meals'), days: await get('days') }; old.close(); return out;
}
async function adopt(data) {
  const at = Date.now(), ms = (data.meals || []).map(cleanMeal).filter(Boolean), ds = (data.days || []).map(cleanDay).filter(Boolean), months = new Set();
  for (const m of ms) {
    const was = meals.find(x => x.id === m.id); m.updated = Math.max(at, (graves.get(m.id)?.updated || 0) + 1);
    if (was && was.photoPath && (!m.photo || m.photo === was.photo)) { m.photoPath = was.photoPath; m.photo = was.photo; }
    else if (was?.photoPath) state.trash.push(was.photoPath);
    if (was) months.add(was.date.slice(0, 7));
    meals = meals.filter(x => x.id !== m.id); meals.push(m); graves.delete(m.id); months.add(m.date.slice(0, 7));
  }
  for (const d of ds) { d.water = Math.max(d.water, days[d.date]?.water || 0); d.updated = at; days[d.date] = d; months.add(d.date.slice(0, 7)); }
  await Vault.put([...ms.map(m => ['m:' + m.id, m]), ...ds.map(d => ['d:' + d.date, d])]);
  await touch(...months); return ms.length;
}
async function signIn(repo, token, password, remember) {
  login = { repo, token };
  try {
    await Sync.check();
    await Vault.create(password, remember); await Vault.put([['login', login]]);
    const old = await oldMeals(); if (old) await adopt(old);
    await touch('settings'); await Sync.now();
  } catch (e) { login = null; $('#alert').hidden = true; await Vault.destroy(); meals = []; days = {}; graves = new Map(); state = { shas: {}, dirty: {}, trash: [], lastSync: 0 }; throw e; }
  indexedDB.deleteDatabase('plates-tracker');
}
document.addEventListener('submit', async e => {
  const f = e.target; if (!['setup', 'unlock', 'retoken'].includes(f.id)) return; e.preventDefault();
  if (f.id === 'unlock') return busy(f, 'Unlocking', async () => {
    if (!await Vault.unlock($('#pass').value, $('#stay').checked)) { gateError('That password is not right. Try again.'); $('#pass').select(); return; }
    await load(); start();
  });
  if (f.id === 'setup') return busy(f, 'Signing in', async () => {
    const repo = $('#repo').value.trim().replace(/^https:\/\/github\.com\//, '').replace(/(\.git)?\/?$/, '');
    if (!/^[\w-]+\/[\w.-]+$/.test(repo)) return gateError('Write the repository as username/plates-data.');
    if (!$('#token').value.trim()) return gateError('Paste the access token from step 2.');
    if ($('#pass').value.length < 8) return gateError('Choose a password with at least 8 characters.');
    try { await signIn(repo, $('#token').value.trim(), $('#pass').value, $('#stay').checked); start(true); }
    catch (x) { console.warn(x); gateError(x.status === 401 ? 'GitHub does not accept this token. Copy it again, or create a new one.' : x.status === 'public' ? 'This repository is public. Make it private on GitHub, then sign in again.' : x instanceof TypeError ? 'GitHub could not be reached. Check your connection and try again.' : problem(x.status)); }
  });
  const t = $('#newtoken').value.trim(); if (!t) return;
  const was = login; login = { ...login, token: t };
  try { await Sync.check(); await Vault.put([['login', login]]); render(); toast('Token saved.'); Sync.quiet(); }
  catch (x) { login = was; toast(x instanceof TypeError ? 'GitHub could not be reached. Try again.' : problem(x.status).replace(' Add a new one in Settings.', '')); }
});

const VIEWS = { today: viewToday, week: viewWeek, plates: viewPlates, settings: viewSettings };
let route = 'today';
function render(top) {
  if (!login) return;
  const r = location.hash.slice(1); route = VIEWS[r] ? r : 'today';
  VIEWS[route](); landed = '';
  document.querySelectorAll('#nav a').forEach(a => a.hash === '#' + route ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (top) scrollTo(0, 0);
}
function go(r) { if (location.hash === '#' + r) render(true); else location.hash = r; }

/* ---------- toast ---------- */
let toastTimer;
function toast(text, undo) {
  const t = $('#toast'); clearTimeout(toastTimer); t.textContent = text; t.hidden = false;
  if (undo) { const b = document.createElement('button'); b.textContent = 'Undo'; b.onclick = () => { t.hidden = true; undo(); }; t.append(b); }
  else t.append(document.createTextNode('\u2002'));
  toastTimer = setTimeout(() => t.hidden = true, undo ? 7000 : 4000);
}

/* ---------- editor ---------- */
const ed = $('#editor'); let cur, mealTouched, original;
function openEditor(m) {
  const isNew = !m, time = day === today() ? clock() : '13:00';
  cur = m ? structuredClone(m) : { id: newId(), name: '', date: day, time, meal: mealAt(time), groups: {}, photo: '', photoPath: '', note: '', kcal: '', protein: '' };
  cur.groups ||= {}; mealTouched = !isNew;
  $('#ed-title').textContent = isNew ? 'Add a plate' : 'Edit plate';
  $('#delete').hidden = isNew; $('#name-error').hidden = true;
  for (const f of ['name', 'date', 'time', 'note', 'kcal', 'protein']) $('#' + f).value = cur[f] ?? '';
  $('#date').max = today(); $('#photo').value = '';
  $('#numbers').hidden = !prefs.numbers;
  $('#names').innerHTML = library().map(p => `<option value="${esc(p.last.name)}">`).join('');
  $('#meal').innerHTML = MEALS.map(x => `<label><input type="radio" name="meal" value="${x}"><span>${x}</span></label>`).join('');
  drawEditor(); original = cur.photo; ed.showModal(); ed.scrollTop = 0;
}
function drawEditor() {
  $('#ed-preview').innerHTML = plate(cur.groups, cur.photo);
  $('#photo-label').textContent = cur.photo ? 'Change photo' : 'Add a photo';
  $('#photo-remove').hidden = !cur.photo;
  const box = $('#groups');
  if (!box.children.length) box.innerHTML = GROUPS.map(([id, l, c]) => `<button type="button" data-g="${id}"><i class="dot" style="background:${c}"></i><span>${l}</span><span class="pips"></span></button>`).join('');
  for (const b of box.children) {
    const n = cur.groups[b.dataset.g] || 0; b.dataset.n = n;
    b.lastElementChild.innerHTML = '<i></i>'.repeat(n);
    b.setAttribute('aria-label', `${b.children[1].textContent}: ${['none', 'some', 'more', 'most'][n]}`);
  }
  document.querySelectorAll('[name=meal]').forEach(r => r.checked = r.value === cur.meal);
}
$('#groups').onclick = e => { const b = e.target.closest('[data-g]'); if (!b) return; const g = b.dataset.g; cur.groups[g] = ((cur.groups[g] || 0) + 1) % 4; drawEditor(); };
$('#meal').onchange = e => { cur.meal = e.target.value; mealTouched = true; };
$('#time').onchange = e => { if (!mealTouched && e.target.value) { cur.meal = mealAt(e.target.value); drawEditor(); } };
$('#name').oninput = e => {
  $('#name-error').hidden = true;
  const known = library().find(p => norm(p.last.name) === norm(e.target.value));
  if (known && !Object.values(cur.groups).some(Boolean)) {
    cur.groups = { ...known.last.groups }; $('#kcal').value ||= known.last.kcal ?? ''; $('#protein').value ||= known.last.protein ?? ''; drawEditor();
  }
};
$('#photo').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  const url = URL.createObjectURL(f), target = cur;
  try {
    const img = new Image(); img.src = url; await img.decode();
    const s = Math.min(img.naturalWidth, img.naturalHeight), c = document.createElement('canvas'); c.width = c.height = Math.min(640, s);
    c.getContext('2d').drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, c.width, c.height);
    target.photo = c.toDataURL('image/jpeg', .8); if (cur === target) drawEditor();
  } catch { toast('That photo could not be opened. Try a JPG or PNG.'); ed.close(); ed.showModal(); }
  finally { URL.revokeObjectURL(url); e.target.value = ''; }
};
$('#photo-remove').onclick = () => { cur.photo = ''; drawEditor(); };
$('#ed-close').onclick = () => ed.close();
$('#form').onsubmit = async e => {
  e.preventDefault();
  const name = $('#name').value.trim();
  if (!name) { $('#name-error').hidden = false; $('#name').focus(); return; }
  const num = f => { const v = $('#' + f).value; return v === '' ? '' : Math.max(0, Math.round(+v) || 0); };
  let date = $('#date').value || day; if (date > today()) date = today();
  Object.assign(cur, { name, date, time: $('#time').value || clock(), note: $('#note').value.trim(), kcal: num('kcal'), protein: num('protein') });
  const prev = meals.find(m => m.id === cur.id); // sync may have moved its photo while the form was open
  if (cur.photo === original) { if (prev) { cur.photo = prev.photo; cur.photoPath = prev.photoPath; } }
  else { if (prev?.photoPath) state.trash.push(prev.photoPath); cur.photoPath = ''; }
  try { await putMeal(cur); } catch (x) { ed.close(); return failed(x); }
  landed = cur.id; ed.close();
  if (route === 'today') day = cur.date;
  render(); toast('Plate saved.');
};
$('#delete').onclick = async () => {
  const gone = meals.find(m => m.id === cur.id); ed.close(); if (!gone) return;
  try { await dropMeal(gone.id); } catch (x) { return failed(x); }
  render(); toast('Plate deleted.', async () => { await undrop(gone).catch(failed); render(); });
};

/* ---------- actions ---------- */
async function again(id) {
  const src = meals.find(m => m.id === id); if (!src) return;
  if (route === 'plates') day = today();
  const time = day === today() ? clock() : src.time;
  const m = { ...structuredClone(src), id: newId(), date: day, time, meal: day === today() ? mealAt(time) : src.meal, photo: '', photoPath: '', note: '' };
  try { await putMeal(m); } catch (x) { return failed(x); }
  landed = m.id; go('today'); scrollTo(0, 0);
  toast(`${m.name} added.`, async () => { await dropMeal(m.id).catch(failed); render(); });
}
function download(name, text, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function restore(file) {
  let data; try { data = JSON.parse(await file.text()); } catch { }
  if (data?.app !== 'plates' || !Array.isArray(data.meals)) return toast('That is not a Plates backup. Choose a file named plates-backup.');
  let n; try { n = await adopt(data); } catch (x) { return failed(x); }
  render(); toast(`${plural(n, 'plate')} restored.`);
}
view.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if ('new' in d) openEditor();
  else if (d.edit) openEditor(meals.find(m => m.id === d.edit));
  else if (d.again) again(d.again);
  else if (d.day) { day = d.day === '0' ? today() : shift(day, +d.day); render(); }
  else if (d.week) { week = shift(week, 7 * d.week); render(); }
  else if (d.goto) { day = d.goto; go('today'); }
  else if (d.cup) {
    const c = +d.cup, was = days[day]?.water || 0, rec = { date: day, water: c === was ? c - 1 : c };
    try { await putDay(rec); } catch (x) { return failed(x); }
    render(); view.querySelector(`[data-cup="${c}"]`)?.focus({ preventScroll: true });
  } else if ('backup' in d) {
    download(`plates-backup-${today()}.json`, JSON.stringify({ app: 'plates', version: 2, meals, days: Object.values(days) }), 'application/json');
    prefs.lastBackup = today(); await savePrefs().catch(failed); render(); toast('Backup saved to your downloads.');
  } else if ('sync' in d) { await Sync.quiet(); if (sync === 'ok') toast('Synced.'); }
  else if ('lock' in d) { await Vault.lock(); location.reload(); }
  else if ('signout' in d || 'forgot' in d) {
    const unsaved = login && Object.keys(state.dirty).length;
    if (!confirm('forgot' in d ? 'The password cannot be recovered. You can clear this device and sign in again with a GitHub token. Meals already synced come back. Changes that never synced are lost. Clear this device?'
      : unsaved ? 'Some changes are not on GitHub yet and will be lost. Sign out anyway?' : 'Sign out and remove your meals from this device? They stay on GitHub.')) return;
    login = null; await Vault.destroy(); location.reload();
  } else if ('csv' in d) {
    // A leading apostrophe stops spreadsheet apps from running text as a formula
    const q = v => { v = String(v ?? ''); if (/^[=+\-@\t]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; };
    const rows = [['Date', 'Time', 'Meal', 'Plate', ...GROUPS.map(g => g[1]), 'Calories', 'Protein (g)', 'Note'],
      ...[...meals].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).map(m => [m.date, m.time, m.meal, m.name, ...GROUPS.map(([g]) => m.groups?.[g] || 0), m.kcal, m.protein, m.note])];
    download(`plates-${today()}.csv`, '\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n'), 'text/csv');
  }
});
view.addEventListener('input', e => { if (e.target.id === 'search') { query = e.target.value; $('#found').innerHTML = plateList(); } });
view.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.pref) { prefs[t.dataset.pref] = t.checked; await savePrefs().catch(failed); render(); view.querySelector(`[data-pref="${t.dataset.pref}"]`)?.focus(); }
  else if (t.dataset.target) { prefs[t.dataset.target] = Math.max(0, Math.round(+t.value) || 0); await savePrefs().catch(failed); toast('Target saved.'); }
  else if (t.id === 'restore' && t.files[0]) restore(t.files[0]);
});
addEventListener('hashchange', () => render(true));

/* Move on to the new day if the app was left open overnight */
let seen = today();
document.addEventListener('visibilitychange', () => {
  if (document.hidden || seen === today()) return;
  if (day === seen) day = today(); if (week === monday(seen)) week = monday(today());
  seen = today(); if (!ed.open) render();
});
document.addEventListener('visibilitychange', () => { if (login) Sync.soon(document.hidden ? 0 : 300); });
addEventListener('online', () => { if (login) Sync.soon(300); });
ed.addEventListener('close', () => { if (stale) setTimeout(changedElsewhere); });

function start(synced) {
  $('#nav').hidden = false; render(true); navigator.storage?.persist?.();
  if (synced) toast('Signed in. Your meals now save to GitHub.'); else Sync.quiet();
}
(async () => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
  try {
    if (!await Vault.open()) return viewSetup();
    if (!await Vault.resume()) return viewUnlock();
    await load(); if (!login) { await Vault.destroy(); return viewSetup(); }
  } catch (e) { console.error(e); view.innerHTML = '<section class="pad"><h1>Storage is blocked</h1><p>Plates needs to keep data in this browser, and the browser is not allowing it. Leave private browsing or allow site data, then reload.</p></section>'; return; }
  start();
})();
