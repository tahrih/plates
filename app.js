'use strict';
/* Plates: screens and actions. vault.js encrypts what is kept on the device, sync.js saves it to a private GitHub repository. */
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
let foods = new Map(), recipes = new Map(), meals = [], days = {}, graves = new Map(), login = null;
let prefs = { water: true, kcalTarget: 0, proteinTarget: 0, carbsTarget: 0, fatTarget: 0, body: null, lastBackup: '', updated: 0 };
let state = { shas: {}, dirty: {}, trash: [], lastSync: 0 };
const DATE = /^\d{4}-\d\d-\d\d$/, TIME = /^([01]\d|2[0-3]):[0-5]\d$/, ID = /^[\w-]{1,64}$/;
const num = (v, max = 99999) => Math.min(max, Math.max(0, r1(+v || 0)));
const cleanFood = f => f && ID.test(f.id) && (f.deleted || (typeof f.name === 'string' && f.name.trim())) ? (f.deleted ? { id: f.id, deleted: true, updated: +f.updated || 0 } : {
  id: f.id, name: f.name.trim().slice(0, 60), kcal: num(f.kcal, 900), protein: num(f.protein, 100), carbs: num(f.carbs, 100), fat: num(f.fat, 100),
  serve: num(f.serve, 2000) || 100, unit: String(f.unit || '').slice(0, 20), unitG: num(f.unitG, 2000), updated: +f.updated || 0 }) : null;
const cleanItem = i => { const f = cleanFood(i); return f && !f.deleted ? { ...f, updated: undefined, g: num(i.g, 5000) } : null; };
const cleanItems = l => (Array.isArray(l) ? l : []).slice(0, 60).map(cleanItem).filter(Boolean);
const cleanRecipe = r => r && ID.test(r.id) && (r.deleted || typeof r.name === 'string') ? (r.deleted ? { id: r.id, deleted: true, updated: +r.updated || 0 } : { id: r.id, name: r.name.slice(0, 80), items: cleanItems(r.items), updated: +r.updated || 0 }) : null;
/* Check anything that comes from a file before using it. In JSON files "photo" is a path, in backups it is the picture. */
const cleanMeal = m => m && ID.test(m.id) && typeof m.name === 'string' && DATE.test(m.date) && TIME.test(m.time) ? {
  id: m.id, name: m.name.slice(0, 80), date: m.date, time: m.time, meal: MEALS.includes(m.meal) ? m.meal : mealAt(m.time),
  ...(m.groups && typeof m.groups === 'object' && { groups: Object.fromEntries(Object.entries(m.groups).slice(0, 6).filter(([k, v]) => /^[a-z]+$/.test(k) && v > 0).map(([k, v]) => [k, num(v, 3)])) }),
  items: cleanItems(m.items),
  photo: /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(m.photo) ? m.photo : '', photoPath: /^photos\/[\w-]+\.jpg$/.test(m.photo) ? m.photo : '',
  note: String(m.note || '').slice(0, 200), kcal: num(m.kcal), protein: num(m.protein), carbs: num(m.carbs), fat: num(m.fat), updated: +m.updated || 0 } : null;
const cleanGrave = g => g && ID.test(g.id) && DATE.test(g.date) ? { id: g.id, date: g.date, deleted: true, updated: +g.updated || 0 } : null;
const cleanDay = d => d && DATE.test(d.date) ? { date: d.date, water: Math.min(20, Math.max(0, Math.round(+d.water) || 0)), updated: +d.updated || 0 } : null;
const cleanPrefs = p => ({ water: !!p.water, kcalTarget: num(p.kcalTarget), proteinTarget: num(p.proteinTarget), carbsTarget: num(p.carbsTarget), fatTarget: num(p.fatTarget), updated: +p.updated || 0,
  body: p.body && typeof p.body === 'object' ? { sex: p.body.sex === 'female' ? 'female' : 'male', age: num(p.body.age, 120), height: num(p.body.height, 250), weight: num(p.body.weight, 400), activity: +p.body.activity || 1.55, aim: ['lose', 'gain'].includes(p.body.aim) ? p.body.aim : 'keep' } : null });
function empty() { meals = []; days = {}; graves = new Map(); foods = new Map(); recipes = new Map(); }

async function load() {
  empty();
  for (const [k, v] of await Vault.all()) {
    if (k === 'login') login = v; else if (k === 'p') Object.assign(prefs, v); else if (k === 's') Object.assign(state, v);
    else if (k[0] === 'f') foods.set(v.id, v); else if (k[0] === 'r') recipes.set(v.id, v);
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

/* ---------- ingredients and plates ---------- */
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
/* Starters first, then the person's own version on top of them */
function foodList() {
  const all = new Map(STARTERS.map(f => [f.id, f])); foods.forEach((f, id) => f.deleted ? all.delete(id) : all.set(id, f));
  return [...all.values()].sort((a, b) => a.name.localeCompare(b.name));
}
const foodById = id => { const f = foods.get(id) || STARTERS.find(x => x.id === id); return f && !f.deleted ? f : null; };
function findFoods(q) {
  const words = plain(q).split(/\s+/).filter(Boolean), at = f => plain(f.name).startsWith(words[0] || '') ? 0 : 1;
  return foodList().filter(f => words.every(w => plain(f.name).includes(w))).sort((a, b) => at(a) - at(b));
}
const recipeList = () => [...recipes.values()].filter(r => !r.deleted).sort((a, b) => a.name.localeCompare(b.name));
/* A saved plate always uses the current values of its ingredients */
const fresh = items => items.map(i => ({ ...i, ...foodById(i.id), g: i.g }));
const timesEaten = name => meals.filter(m => norm(m.name) === norm(name)).length;
async function putFood(f) { f.updated = Date.now(); foods.set(f.id, f); await Vault.put([['f:' + f.id, f]]); await touch('ingredients'); }
async function putRecipe(r) { r.updated = Date.now(); recipes.set(r.id, r); await Vault.put([['r:' + r.id, r]]); await touch('plates'); }

const mealTotals = m => m.items?.length ? totals(m.items) : Object.fromEntries(MACROS.map(k => [k, +m[k] || 0]));
const addUp = list => list.map(mealTotals).reduce((a, t) => Object.fromEntries(MACROS.map(k => [k, r1(a[k] + t[k])])), { kcal: 0, protein: 0, carbs: 0, fat: 0 });
const goal = () => prefs.kcalTarget ? { kcal: prefs.kcalTarget, protein: prefs.proteinTarget, carbs: prefs.carbsTarget, fat: prefs.fatTarget } : null;
const n0 = n => Math.round(n).toLocaleString('en-GB');
const NAMES = { protein: 'Protein', carbs: 'Carbs', fat: 'Fat' };
const macroLine = t => `${n0(t.kcal)} kcal, protein ${n0(t.protein)} g, carbs ${n0(t.carbs)} g, fat ${n0(t.fat)} g`;

/* ---------- drawing ---------- */
/* A plate split by where its calories come from */
function plate(t, photo) {
  const parts = [['protein', 4], ['carbs', 4], ['fat', 9]].map(([k, c]) => [t[k] * c, `var(--${k})`]).filter(p => p[0] > 0), sum = parts.reduce((a, p) => a + p[0], 0);
  let a = -Math.PI / 2;
  const pt = (r, x) => `${(50 + r * Math.cos(x)).toFixed(2)} ${(50 + r * Math.sin(x)).toFixed(2)}`;
  const food = parts.map(([v, c]) => {
    if (parts.length === 1) return `<circle cx="50" cy="50" r="34" fill="${c}"/>`;
    const b = a + v / sum * 2 * Math.PI, s = `<path d="M50 50L${pt(34, a)}A34 34 0 ${b - a > Math.PI ? 1 : 0} 1 ${pt(34, b)}Z" fill="${c}" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/>`; a = b; return s;
  }).join('');
  if (photo) return `<img class="pic" src="${esc(photo)}" alt="">`;
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="49" fill="#fff"/><circle cx="50" cy="50" r="47.600" fill="none" stroke="#1b3a94" stroke-width="1.5"/>${food || '<circle cx="50" cy="50" r="34" fill="#edf1fc"/>'}</svg>`;
}
/* The day as one plate: the rim fills up as you eat */
function dayPlate(eaten, g) {
  const part = g ? Math.min(1, eaten.kcal / g.kcal) : 0, len = 2 * Math.PI * 44, left = g ? g.kcal - eaten.kcal : 0;
  return `<svg class="dayplate" viewBox="0 0 100 100" role="img" aria-label="${g ? `${n0(eaten.kcal)} of ${n0(g.kcal)} calories eaten` : `${n0(eaten.kcal)} calories eaten`}"><circle cx="50" cy="50" r="49.500" fill="#fff"/><circle cx="50" cy="50" r="44" fill="none" stroke="#dfe6f8" stroke-width="7"/>
    ${part ? `<circle cx="50" cy="50" r="44" fill="none" stroke="#f0b429" stroke-width="7" stroke-linecap="round" stroke-dasharray="${part * len} ${len}" transform="rotate(-90 50 50)"/>` : ''}
    <text x="50" y="52" text-anchor="middle" font-size="21" font-weight="700" fill="#14214d">${n0(g ? Math.abs(left) : eaten.kcal)}</text><text x="50" y="65" text-anchor="middle" font-size="9.500" fill="#4f5b82">${g ? left >= 0 ? 'kcal left' : 'kcal over' : 'kcal eaten'}</text></svg>`;
}
const bars = (t, g) => `<dl class="bars">${Object.keys(NAMES).map(k => `<div><dt>${NAMES[k]}</dt><dd class="num">${n0(t[k])}${g ? ` of ${n0(g[k])}` : ''} g</dd>${g ? `<span class="bar"><i style="width:${Math.min(100, g[k] ? t[k] / g[k] * 100 : 0)}%;background:var(--${k})"></i></span>` : ''}</div>`).join('')}</dl>`;
const arrow = d => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}"/></svg>`;

/* ---------- views ---------- */
let day = today(), week = monday(today()), query = '';
const view = $('#view');
const recipeRow = (r, where) => { const t = totals(fresh(r.items)); return `<li>${plate(t)}<button class="who" data-recipe="${esc(r.id)}"><b dir="auto">${esc(r.name)}</b><small>${macroLine(t)}</small></button><button class="btn" data-log="${esc(r.id)}" aria-label="Add ${esc(r.name)} to ${where}">Add</button></li>`; };

function viewToday() {
  const list = mealsOn(day), isToday = day === today(), g = goal(), eaten = addUp(list), cups = days[day]?.water || 0;
  const name = isToday ? 'Today' : day === shift(today(), -1) ? 'Yesterday' : fmt(day, { weekday: 'long' });
  const quick = recipeList().map(r => [timesEaten(r.name), r]).sort((a, b) => b[0] - a[0]).slice(0, 4).map(x => x[1]);
  view.innerHTML = `<section class="cloth">
    <div class="dayhead"><button class="step" data-day="-1" aria-label="Previous day">${arrow(-1)}</button>
      <div><h1>${name}</h1><p>${fmt(day, { day: 'numeric', month: 'long', year: 'numeric' })}</p></div>
      ${isToday ? '' : '<button class="quiet" data-day="0">Go to today</button>'}
      <button class="step" data-day="1" aria-label="Next day" ${isToday ? 'disabled' : ''}>${arrow(1)}</button></div>
    <div class="gauge">${dayPlate(eaten, g)}<div>${bars(eaten, g)}</div></div>
    <div class="btns"><button class="btn light" data-new>Build a plate</button><a class="btn ghost" href="#goal">${g ? 'Change goal' : 'Set my daily goal'}</a></div>
  </section><div class="under"><div>
    <section class="pad"><h2>Meals</h2>${list.length ? `<ul class="rows">${list.map(m => { const t = mealTotals(m); return `<li><button class="meal" data-edit="${esc(m.id)}">${plate(t, m.photo)}<span class="who"><b dir="auto">${esc(m.name)}</b><small>${m.meal}, ${m.time}</small><small>${m.items?.length || t.kcal ? `Protein ${n0(t.protein)} g, carbs ${n0(t.carbs)} g, fat ${n0(t.fat)} g` : 'No ingredients yet. Tap to add them.'}</small></span><strong class="num">${n0(t.kcal)}<small> kcal</small></strong></button></li>`; }).join('')}</ul>` : `<p class="hint">Nothing logged ${isToday ? 'yet today' : 'on this day'}. Build a plate from your ingredients to see its calories and macros.</p>`}</section></div><div>
    <section class="pad"><h2>Saved plates</h2>${quick.length ? `<p class="hint">Add logs it ${isToday ? 'now' : 'on this day'}. Tap the name to change it.</p><ul class="rows">${quick.map(r => recipeRow(r, 'this day')).join('')}</ul>` : '<p class="hint">Plates you save show up here, so next time takes one tap.</p>'}</section>
    ${prefs.water ? `<section class="pad"><h2>Water</h2><p class="hint">${cups} ${cups === 1 ? 'glass' : 'glasses'} so far. Tap a glass to fill or empty it.</p><div class="water">${Array.from({ length: Math.max(8, Math.min(20, cups + 1)) }, (_, i) => `<button class="glass" data-cup="${i + 1}" aria-pressed="${i < cups}" aria-label="Glass ${i + 1}"><svg viewBox="0 0 20 26" aria-hidden="true"><path class="fill" d="M3.2 8h13.6l-1.6 16H4.800z"/><path d="M2 2h16l-2.200 22H4.200z"/></svg></button>`).join('')}</div></section>` : ''}
  </div></div>`;
}

function viewWeek() {
  const ds = Array.from({ length: 7 }, (_, i) => shift(week, i)), g = goal(), thisWeek = week === monday(today());
  const sums = ds.map(d => { const l = mealsOn(d); return l.length ? addUp(l) : null; }), logged = sums.filter(Boolean), top = Math.max(g?.kcal || 0, ...logged.map(t => t.kcal), 1) * 1.08;
  const avg = k => logged.reduce((a, t) => a + t[k], 0) / logged.length;
  view.innerHTML = `<section class="cloth"><div class="dayhead"><button class="step" data-week="-1" aria-label="Previous week">${arrow(-1)}</button>
    <div><h1>${thisWeek ? 'This week' : 'Week of ' + fmt(week, { day: 'numeric', month: 'long' })}</h1><p>${fmt(ds[0], { day: 'numeric', month: 'short' })} to ${fmt(ds[6], { day: 'numeric', month: 'short', year: 'numeric' })}</p></div>
    <button class="step" data-week="1" aria-label="Next week" ${thisWeek ? 'disabled' : ''}>${arrow(1)}</button></div></section>
  <div class="solo"><section class="pad"><h2>Calories each day</h2><p class="hint">${g ? `The line marks your goal of ${n0(g.kcal)} kcal. ` : ''}Tap a day to open it.</p>
    <div class="week">${ds.map((d, i) => { const t = sums[i]; return `<button class="wday ${d === today() ? 'now' : ''}" data-goto="${d}" ${d > today() ? 'disabled' : ''}><b>${fmt(d, { weekday: 'short' })} ${fmt(d, { day: 'numeric' })}</b><span class="lane">${t ? `<i style="width:${t.kcal / top * 100}%"></i>` : ''}${g ? `<u style="left:${g.kcal / top * 100}%"></u>` : ''}</span><span class="num">${t ? `${n0(t.kcal)} kcal<small>${n0(t.protein)} g protein</small>` : '<small>Nothing logged</small>'}</span></button>`; }).join('')}</div></section>
  ${logged.length ? `<section class="pad"><h2>Average per logged day</h2><ul class="facts"><li>Calories <b class="num">${n0(avg('kcal'))}${g ? ` of ${n0(g.kcal)}` : ''} kcal</b></li>${Object.keys(NAMES).map(k => `<li>${NAMES[k]} <b class="num">${n0(avg(k))}${g ? ` of ${n0(g[k])}` : ''} g</b></li>`).join('')}<li>Days logged <b class="num">${logged.length} of 7</b></li></ul></section>` : ''}</div>`;
}

function plateList() {
  const l = recipeList().filter(r => plain(r.name).includes(plain(query)));
  return l.length ? `<ul class="rows">${l.map(r => recipeRow(r, 'today')).join('')}</ul>` : `<p class="hint gap">${query ? 'No saved plate matches that.' : 'No saved plates yet. Build one, and it stays here for next time.'}</p>`;
}
function viewPlates() {
  view.innerHTML = `<section class="cloth"><h1>Plates</h1><p class="sub">Meals you eat often, ready to add to today.</p><div class="btns"><button class="btn light" data-newrecipe>New saved plate</button></div></section>
  <div class="solo"><section class="pad"><label class="field">Find a plate <input type="search" id="search" value="${esc(query)}"></label><div id="found">${plateList()}</div></section></div>`;
}
function ingredientList() {
  const l = findFoods(query);
  return l.length ? `<ul class="rows">${l.map(f => `<li><button class="meal" data-food="${esc(f.id)}"><span class="who"><b dir="auto">${esc(f.name)}</b><small>Protein ${f.protein} g, carbs ${f.carbs} g, fat ${f.fat} g</small></span><strong class="num">${n0(f.kcal)}<small> kcal</small></strong></button></li>`).join('')}</ul>` : '<p class="hint gap">No ingredient matches that. Add it with New ingredient.</p>';
}
function viewIngredients() {
  view.innerHTML = `<section class="cloth"><h1>Ingredients</h1><p class="sub">Values per 100 g. Tap one to change it to match your packet.</p><div class="btns"><button class="btn light" data-newfood>New ingredient</button></div></section>
  <div class="solo"><section class="pad"><label class="field">Find an ingredient <input type="search" id="search" value="${esc(query)}" placeholder="Chicken, rice, eggs"></label><div id="found">${ingredientList()}</div></section></div>`;
}

const pick = (name, opts, val) => `<div class="seg" style="--n:${opts.length}">${opts.map(([v, l]) => `<label><input type="radio" name="${name}" value="${v}" ${String(v) === String(val) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`;
function viewGoal() {
  const b = prefs.body || {}, g = goal(), f = (id, label, v, min, max) => `<label class="field">${label} <input type="number" inputmode="decimal" step="any" id="${id}" min="${min}" max="${max}" value="${v || ''}"></label>`;
  view.innerHTML = `<section class="cloth"><h1>Daily goal</h1><p class="sub">${g ? `Now: ${macroLine(g)}.` : 'Work it out from your body and training, or type your own.'}</p></section><div class="under goal"><div>
  <section class="pad"><h2>Work it out for me</h2><form id="calc" class="stack" novalidate>
    <fieldset><legend>Sex</legend>${pick('sex', [['male', 'Male'], ['female', 'Female']], b.sex)}</fieldset>
    <div class="row three">${f('age', 'Age', b.age, 18, 100)}${f('height', 'Height (cm)', b.height, 120, 230)}${f('weight', 'Weight (kg)', b.weight, 30, 300)}</div>
    <label class="field">Training <select id="activity">${[[1.2, 'Little or no exercise'], [1.375, 'Gym 1 to 3 days a week'], [1.55, 'Gym 3 to 5 days a week'], [1.725, 'Gym 6 or 7 days a week']].map(([v, l]) => `<option value="${v}" ${(b.activity || 1.55) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <fieldset><legend>What do you want?</legend>${pick('aim', [['lose', 'Lose fat'], ['keep', 'Maintain'], ['gain', 'Gain muscle']], b.aim || 'keep')}</fieldset>
    <p class="error" id="calc-error" role="alert" hidden></p><button class="btn">Work out my goal</button></form></section></div><div>
  <section class="pad"><h2>My goal for each day</h2><form id="goalform" class="stack" novalidate><p class="hint" id="calc-note">${g ? 'Change any number you like.' : 'Fill these in yourself, or use the calculator.'}</p>
    <div class="row">${f('g-kcal', 'Calories', g?.kcal, 0, 9999)}${f('g-protein', 'Protein (g)', g?.protein, 0, 999)}</div><div class="row">${f('g-carbs', 'Carbs (g)', g?.carbs, 0, 1999)}${f('g-fat', 'Fat (g)', g?.fat, 0, 999)}</div>
    <p class="hint" id="goal-sum"></p><p class="error" id="goal-error" role="alert" hidden></p><button class="btn primary">Save goal</button>
    <p class="hint">The calculator gives a starting estimate for healthy adults, not medical advice. If you are pregnant, have a health condition or have had an eating disorder, set your numbers with a doctor or dietitian.</p></form></section></div></div>`;
  goalSum();
}
const val = id => Math.max(0, +$('#' + id).value || 0);
function goalSum() { const s = val('g-protein') * 4 + val('g-carbs') * 4 + val('g-fat') * 9, k = val('g-kcal'); $('#goal-sum').textContent = s && k && Math.abs(s - k) > k * 0.05 ? `These macros add up to ${n0(s)} kcal, not ${n0(k)}.` : ''; }
document.addEventListener('submit', async e => {
  const say = (id, t) => { const x = $(id); x.textContent = t; x.hidden = !t; };
  if (e.target.id === 'calc') {
    e.preventDefault();
    const b = { sex: $('[name=sex]:checked')?.value, age: val('age'), height: val('height'), weight: val('weight'), activity: +$('#activity').value, aim: $('[name=aim]:checked').value };
    if (!b.sex || !b.age || !b.height || !b.weight) return say('#calc-error', 'Choose your sex and fill in age, height and weight.');
    if (b.age < 18) return say('#calc-error', 'This calculator is for adults. Under 18, ask a doctor or dietitian what you need.');
    if (b.height < 120 || b.height > 230 || b.weight < 30 || b.weight > 300 || b.age > 100) return say('#calc-error', 'Check your height in centimetres and weight in kilograms.');
    say('#calc-error', ''); const n = dailyNeeds(b); prefs.body = b;
    for (const k of MACROS) $('#g-' + k).value = n[k]; goalSum();
    $('#calc-note').textContent = `You use about ${n0(n.upkeep)} kcal a day. ${n.changed ? 'Your weight is already low for your height, so this keeps you where you are instead of cutting calories. ' : ''}Check the numbers, then save.`;
    $('#goalform').scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  } else if (e.target.id === 'goalform') {
    e.preventDefault();
    if (!val('g-kcal') || !val('g-protein')) return say('#goal-error', 'Fill in at least calories and protein.');
    if (val('g-kcal') < 1200) return say('#goal-error', 'A goal under 1,200 kcal is too low without medical supervision. Set a higher number.');
    const k = val('g-kcal'), p = val('g-protein'); let c = val('g-carbs'), f = val('g-fat');
    if (!f) f = Math.round(k * 0.25 / 9); if (!c) c = Math.max(0, Math.round((k - p * 4 - f * 9) / 4));
    Object.assign(prefs, { kcalTarget: k, proteinTarget: p, carbsTarget: c, fatTarget: f });
    try { await savePrefs(); } catch (x) { return failed(x); } go('today'); toast('Goal saved.');
  }
});

function viewSettings() {
  view.innerHTML = `<section class="cloth"><h1>Settings</h1></section><div class="solo">
  <section class="pad"><h2>Daily goal</h2><div class="stack"><p>${goal() ? macroLine(goal()) + '.' : 'Not set yet.'}</p><div><a class="btn" href="#goal">${goal() ? 'Change goal' : 'Set my daily goal'}</a></div></div></section>
  <section class="pad"><h2>Water</h2><label class="switch"><input type="checkbox" data-pref="water" ${prefs.water ? 'checked' : ''}><span>Count glasses on the Today page</span></label></section>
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
  if (ed.open || fd.open || route === 'goal' || (view.contains(document.activeElement) && document.activeElement.tagName === 'INPUT')) { stale = true; return; }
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
  for (const [list, clean, map, k, name] of [[data.ingredients, cleanFood, foods, 'f:', 'ingredients'], [data.plates, cleanRecipe, recipes, 'r:', 'plates']]) {
    const l = (Array.isArray(list) ? list : []).map(clean).filter(Boolean); if (!l.length) continue;
    for (const x of l) { x.updated = at; map.set(x.id, x); } await Vault.put(l.map(x => [k + x.id, x])); months.add(name);
  }
  await touch(...months); return ms.length;
}
async function signIn(repo, token, password, remember) {
  login = { repo, token };
  try {
    await Sync.check();
    await Vault.create(password, remember); await Vault.put([['login', login]]);
    const old = await oldMeals(); if (old) await adopt(old);
    await touch('settings'); await Sync.now();
  } catch (e) { login = null; $('#alert').hidden = true; await Vault.destroy(); empty(); state = { shas: {}, dirty: {}, trash: [], lastSync: 0 }; throw e; }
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

const VIEWS = { today: viewToday, week: viewWeek, plates: viewPlates, ingredients: viewIngredients, goal: viewGoal, settings: viewSettings };
let route = 'today';
function render(top) {
  if (!login) return;
  const r = location.hash.slice(1); const next = VIEWS[r] ? r : 'today'; if (next !== route) query = ''; route = next;
  VIEWS[route]();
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

/* ---------- plate builder ---------- */
const ed = $('#editor'); let cur, mode, original, mealTouched, nameTouched, share;
function openEditor(src, as = 'meal') {
  mode = as; const isNew = !src, time = day === today() ? clock() : '13:00';
  cur = src ? structuredClone(src) : mode === 'meal' ? { id: newId(), name: '', date: day, time, meal: mealAt(time), items: [], photo: '', photoPath: '', note: '' } : { id: newId(), name: '', items: [] };
  cur.items ||= []; if (mode === 'recipe') cur.items = fresh(cur.items);
  mealTouched = nameTouched = !isNew; original = cur.photo; share = { Breakfast: 4, Lunch: 3, Snack: 2, Dinner: 1 }[cur.meal] || 1;
  $('#ed-title').textContent = mode === 'recipe' ? (isNew ? 'New saved plate' : 'Edit saved plate') : isNew ? 'Build a plate' : 'Edit meal';
  $('#delete').hidden = isNew; $('#delete').textContent = mode === 'recipe' ? 'Delete' : 'Delete meal'; $('#save').textContent = mode === 'recipe' ? 'Save plate' : isNew ? `Add to ${day === today() ? 'today' : 'this day'}` : 'Save meal';
  $('#ed-error').hidden = true; $('#when').hidden = $('#extras').hidden = $('#keep-row').hidden = mode === 'recipe'; $('#when').open = $('#extras').open = false;
  $('#name').value = cur.name; $('#keep').checked = false; $('#food-q').value = ''; $('#photo').value = '';
  if (mode === 'meal') {
    for (const f of ['date', 'time', 'note']) $('#' + f).value = cur[f] ?? ''; $('#date').max = today();
    $('#meal').innerHTML = MEALS.map(x => `<label><input type="radio" name="meal" value="${x}"><span>${x}</span></label>`).join(''); drawMeal(); drawPhoto();
  }
  drawResults(); drawItems(); ed.showModal(); ed.scrollTop = 0;
}
function drawMeal() { document.querySelectorAll('[name=meal]').forEach(r => r.checked = r.value === cur.meal); $('#when-sum').textContent = `${cur.meal}, ${$('#time').value}`; }
function drawPhoto() { $('#ed-photo').innerHTML = cur.photo ? plate({}, cur.photo) : ''; $('#photo-label').textContent = cur.photo ? 'Change photo' : 'Add a photo'; $('#photo-remove').hidden = !cur.photo; }
function drawResults() {
  const q = $('#food-q').value, l = q.trim() ? findFoods(q).slice(0, 7) : [];
  $('#results').innerHTML = q.trim() ? l.map(f => `<button type="button" data-pick="${esc(f.id)}"><b dir="auto">${esc(f.name)}</b><small>${n0(f.kcal)} kcal, protein ${f.protein} g per 100 g</small></button>`).join('') + `<button type="button" data-make><b>New ingredient: <span dir="auto">${esc(q.trim())}</span></b><small>Add its calories and macros</small></button>` : '';
}
const unitText = i => i.unitG ? `${r1(i.g / i.unitG)} ${i.unit}${i.g === i.unitG ? '' : 's'}, ` : '';
const itemLine = i => { const t = totals([i]); return `${unitText(i)}${n0(t.kcal)} kcal, protein ${n0(t.protein)} g`; };
function drawItems() {
  $('#items').innerHTML = cur.items.map((i, n) => `<li><div class="ihead"><b dir="auto">${esc(i.name)}</b><button type="button" class="quiet" data-drop="${n}" aria-label="Remove ${esc(i.name)}">Remove</button></div>
    <div class="iamt"><button type="button" class="pm" data-less="${n}" aria-label="Less ${esc(i.name)}">−</button><label><input type="number" inputmode="decimal" min="0" max="5000" step="any" data-g="${n}" value="${i.g}" aria-label="${esc(i.name)} in grams"><span>g</span></label><button type="button" class="pm" data-more="${n}" aria-label="More ${esc(i.name)}">+</button><small class="num" data-line="${n}">${itemLine(i)}</small></div></li>`).join('');
  $('#items-hint').hidden = cur.items.length > 0; $('#fit-note').textContent = ''; drawTotals();
}
const leftToday = () => { const g = goal(); if (!g) return null; const e = addUp(mealsOn($('#date').value || day).filter(m => m.id !== cur.id)); return Object.fromEntries(MACROS.map(k => [k, r1(g[k] - e[k])])); };
function drawTotals() {
  const t = totals(cur.items), left = mode === 'meal' ? leftToday() : null;
  $('#totals').innerHTML = `<div class="tplate">${plate(t)}</div><dl><div><dt>Calories</dt><dd>${n0(t.kcal)}</dd></div>${Object.keys(NAMES).map(k => `<div><dt><i class="dot" style="background:var(--${k})"></i>${NAMES[k]}</dt><dd>${n0(t[k])} g</dd></div>`).join('')}</dl>`;
  const a = left && Object.fromEntries(MACROS.map(k => [k, left[k] - t[k]])), say = (v, u) => v >= 0 ? `${n0(v)}${u} left` : `${n0(-v)}${u} over`;
  $('#after').textContent = a ? `After this plate: ${say(a.kcal, ' kcal')}, protein ${say(a.protein, ' g')}.` : '';
  $('#fit').hidden = !(left && cur.items.length); $('#nogoal').hidden = mode !== 'meal' || !!left;
  if (left) { $('#share').innerHTML = [1, 2, 3, 4].map(n => `<label><input type="radio" name="share" value="${n}" ${n === share ? 'checked' : ''}><span>${n}</span></label>`).join(''); drawAim(left); }
  if (!nameTouched) $('#name').placeholder = autoName() || 'Chicken and rice';
}
function drawAim(left) { $('#aim').textContent = left.kcal > 0 ? `Aims for about ${n0(left.kcal / share)} kcal and ${n0(Math.max(0, left.protein) / share)} g protein on this plate.` : 'Today\'s calorie goal is already reached, so there is nothing left to divide.'; $('#fit-go').disabled = left.kcal <= 0; }
const autoName = () => { const n = [...cur.items].sort((a, b) => b.g * b.kcal - a.g * a.kcal).slice(0, 3).map(i => i.name.split(/[,(]/)[0].trim()).map((x, k) => k ? x[0].toLowerCase() + x.slice(1) : x); return n.length ? n.slice(0, -1).join(', ') + (n.length > 1 ? ' and ' : '') + n.at(-1) : ''; };
function addItem(f) {
  const has = cur.items.find(i => i.id === f.id); if (has) toast(`${f.name} is already on this plate.`);
  else { const { updated, ...rest } = f; cur.items.push({ ...rest, g: f.serve || 100 }); }
  $('#food-q').value = ''; $('#ed-error').hidden = true; drawResults(); drawItems();
}
$('#food-q').oninput = drawResults;
$('#food-q').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#results button')?.click(); } };
$('#results').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.pick) { addItem(foodById(b.dataset.pick)); $('#food-q').focus(); } else openFood(null, $('#food-q').value.trim(), addItem); };
$('#items').oninput = e => { const n = e.target.dataset.g; if (n == null) return; cur.items[n].g = num(e.target.value, 5000); $(`[data-line="${n}"]`).textContent = itemLine(cur.items[n]); $('#fit-note').textContent = ''; drawTotals(); };
$('#items').onclick = e => {
  const d = e.target.closest('button')?.dataset; if (!d) return;
  if (d.drop) { cur.items.splice(d.drop, 1); return drawItems(); }
  const n = d.less ?? d.more, i = cur.items[n], s = i.unitG || (i.serve <= 20 ? 1 : i.serve <= 50 ? 5 : 10);
  i.g = Math.max(0, r1(i.g + (d.more != null ? s : -s))); $(`[data-g="${n}"]`).value = i.g; $(`[data-line="${n}"]`).textContent = itemLine(i); $('#fit-note').textContent = ''; drawTotals();
};
$('#share').onchange = e => { share = +e.target.value; drawAim(leftToday()); };
$('#fit-go').onclick = () => {
  const left = leftToday(), aim = Object.fromEntries(MACROS.map(k => [k, Math.max(0, left[k] / share)])), gs = amountsFor(cur.items, aim);
  cur.items.forEach((i, n) => i.g = gs[n]); drawItems();
  const t = totals(cur.items), short = k => aim[k] > (k === 'kcal' ? 100 : 8) && t[k] < aim[k] * 0.85, over = k => t[k] > aim[k] * 1.2 + (k === 'kcal' ? 50 : 5);
  const tips = [short('protein') && `protein is ${n0(aim.protein - t.protein)} g short, so add something like chicken, fish, eggs or beans`, short('carbs') && !short('protein') && `carbs are ${n0(aim.carbs - t.carbs)} g short, so add something like rice, bread or potato`, over('fat') && `fat is ${n0(t.fat - aim.fat)} g over, so try a leaner choice`, short('kcal') && !short('protein') && !short('carbs') && `calories are ${n0(aim.kcal - t.kcal)} short`, over('kcal') && `calories are ${n0(t.kcal - aim.kcal)} over`].filter(Boolean);
  $('#fit-note').textContent = tips.length ? `Closest match: ${tips.slice(0, 2).join('. Also, ')}.` : 'Amounts set to match. Change any of them if you like.';
};
$('#meal').onchange = e => { cur.meal = e.target.value; mealTouched = true; drawMeal(); };
$('#time').onchange = () => { if (!mealTouched && $('#time').value) cur.meal = mealAt($('#time').value); drawMeal(); };
$('#date').onchange = drawTotals;
$('#name').oninput = e => { nameTouched = !!e.target.value; };
$('#photo').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  const url = URL.createObjectURL(f), target = cur;
  try {
    const img = new Image(); img.src = url; await img.decode();
    const s = Math.min(img.naturalWidth, img.naturalHeight), c = document.createElement('canvas'); c.width = c.height = Math.min(640, s);
    c.getContext('2d').drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, c.width, c.height);
    target.photo = c.toDataURL('image/jpeg', .8); if (cur === target) drawPhoto();
  } catch { $('#ed-error').textContent = 'That photo could not be opened. Try a JPG or PNG.'; $('#ed-error').hidden = false; }
  finally { URL.revokeObjectURL(url); e.target.value = ''; }
};
$('#photo-remove').onclick = () => { cur.photo = ''; drawPhoto(); };
$('#ed-close').onclick = () => ed.close();
$('#form').onsubmit = async e => {
  e.preventDefault();
  const items = cleanItems(cur.items.filter(i => i.g > 0)), old = mode === 'meal' && !items.length && meals.some(m => m.id === cur.id);
  if (!items.length && !old) { $('#ed-error').textContent = 'Add at least one ingredient with an amount.'; $('#ed-error').hidden = false; $('#food-q').focus(); return; }
  cur.items = items; cur.name = $('#name').value.trim() || autoName() || 'Meal';
  const same = recipeList().find(r => norm(r.name) === norm(cur.name) && r.id !== cur.id);
  try {
    if (mode === 'recipe') { if (same) { $('#ed-error').textContent = 'You already have a saved plate with this name. Choose another.'; $('#ed-error').hidden = false; return; } await putRecipe(cleanRecipe(cur)); }
    else {
      const date = $('#date').value && $('#date').value <= today() ? $('#date').value : today();
      Object.assign(cur, { date, time: $('#time').value || clock(), note: $('#note').value.trim() }, items.length ? totals(items) : {});
      const prev = meals.find(m => m.id === cur.id); // sync may have moved its photo while the form was open
      if (cur.photo === original) { if (prev) { cur.photo = prev.photo; cur.photoPath = prev.photoPath; } }
      else { if (prev?.photoPath) state.trash.push(prev.photoPath); cur.photoPath = ''; }
      await putMeal(cur);
      if ($('#keep').checked && items.length) await putRecipe({ id: same?.id || newId(), name: cur.name, items });
      if (route === 'today') day = cur.date;
    }
  } catch (x) { ed.close(); return failed(x); }
  ed.close(); render(); toast(mode === 'recipe' ? 'Plate saved.' : `${cur.name} added: ${n0(mealTotals(cur).kcal)} kcal.`);
};
$('#delete').onclick = async () => {
  const id = cur.id, was = mode; ed.close();
  try {
    if (was === 'recipe') { const r = recipes.get(id); await putRecipe({ id, deleted: true }); render(); toast('Plate deleted.', async () => { await putRecipe(r).catch(failed); render(); }); }
    else { const gone = meals.find(m => m.id === id); if (!gone) return; await dropMeal(id); render(); toast('Meal deleted.', async () => { await undrop(gone).catch(failed); render(); }); }
  } catch (x) { failed(x); }
};

/* ---------- ingredient form ---------- */
const fd = $('#food'); let food, foodDone;
function openFood(src, name = '', done) {
  food = src ? { ...src } : { id: newId(), name, serve: '', unit: '', unitG: '' }; foodDone = done;
  $('#fd-title').textContent = src ? 'Edit ingredient' : 'New ingredient'; $('#fd-delete').hidden = !src; $('#fd-error').hidden = true; $('#fd-note').textContent = '';
  for (const k of ['name', 'kcal', 'protein', 'carbs', 'fat', 'serve', 'unit', 'unitG']) $('#f-' + k).value = food[k] || (src && MACROS.includes(k) ? 0 : ''); $('#f-per').value = 100;
  fd.showModal(); fd.scrollTop = 0;
}
$('#fd-close').onclick = () => fd.close();
$('#foodform').oninput = () => { const s = val('f-protein') * 4 + val('f-carbs') * 4 + val('f-fat') * 9, k = val('f-kcal'); $('#f-kcal').placeholder = s ? Math.round(s) : ''; $('#fd-note').textContent = k && s && Math.abs(k - s) > Math.max(25, k * 0.25) ? `These macros add up to about ${n0(s)} kcal. Check the label.` : ''; };
$('#foodform').onsubmit = async e => {
  e.preventDefault(); const bad = t => { $('#fd-error').textContent = t; $('#fd-error').hidden = false; }, per = val('f-per'), name = $('#f-name').value.trim();
  if (!name) return bad('Give the ingredient a name.'); if (!per) return bad('Write how many grams the values are for. Most labels use 100.');
  const f = { id: food.id, name }; for (const k of ['protein', 'carbs', 'fat']) f[k] = val('f-' + k) * 100 / per;
  f.kcal = $('#f-kcal').value === '' ? f.protein * 4 + f.carbs * 4 + f.fat * 9 : val('f-kcal') * 100 / per;
  if (f.protein + f.carbs + f.fat > 101) return bad(`That is more than 100 g of macros in 100 g of food. Check the numbers, and that the values are for ${per} g.`);
  if (f.kcal > 905) return bad('No food has more than 900 kcal per 100 g. Check the calories.');
  if (foodList().some(x => x.id !== f.id && plain(x.name) === plain(name))) return bad('You already have an ingredient with this name.');
  Object.assign(f, { unit: $('#f-unit').value.trim(), unitG: val('f-unitG') }); if (!f.unit || !f.unitG) f.unit = f.unitG = ''; f.serve = val('f-serve') || f.unitG || 100;
  const c = cleanFood(f); try { await putFood(c); } catch (x) { return failed(x); }
  fd.close(); if (foodDone) foodDone(c); else render(); toast('Ingredient saved.');
};
$('#fd-delete').onclick = async () => { const f = food; fd.close(); try { await putFood({ id: f.id, deleted: true }); } catch (x) { return failed(x); } render(); toast('Ingredient deleted. Logged meals keep their numbers.', async () => { await putFood(f).catch(failed); render(); }); };

/* ---------- actions ---------- */
async function logRecipe(id) {
  const r = recipes.get(id); if (!r) return; if (route !== 'today') day = today();
  const time = day === today() ? clock() : '13:00', items = cleanItems(fresh(r.items));
  const m = { id: newId(), name: r.name, date: day, time, meal: mealAt(time), items, photo: '', photoPath: '', note: '', ...totals(items) };
  try { await putMeal(m); } catch (x) { return failed(x); }
  go('today'); scrollTo(0, 0); toast(`${m.name} added: ${n0(m.kcal)} kcal.`, async () => { await dropMeal(m.id).catch(failed); render(); });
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
  else if ('newrecipe' in d) openEditor(null, 'recipe');
  else if (d.recipe) openEditor(recipes.get(d.recipe), 'recipe');
  else if (d.log) logRecipe(d.log);
  else if ('newfood' in d) openFood(null, query);
  else if (d.food) openFood(foodById(d.food));
  else if (d.edit) openEditor(meals.find(m => m.id === d.edit));
  else if (d.day) { day = d.day === '0' ? today() : shift(day, +d.day); render(); }
  else if (d.week) { week = shift(week, 7 * d.week); render(); }
  else if (d.goto) { day = d.goto; go('today'); }
  else if (d.cup) {
    const c = +d.cup, was = days[day]?.water || 0, rec = { date: day, water: c === was ? c - 1 : c };
    try { await putDay(rec); } catch (x) { return failed(x); }
    render(); view.querySelector(`[data-cup="${c}"]`)?.focus({ preventScroll: true });
  } else if ('backup' in d) {
    download(`plates-backup-${today()}.json`, JSON.stringify({ app: 'plates', version: 3, meals: meals.map(m => ({ ...m, photoPath: undefined })), days: Object.values(days), ingredients: [...foods.values()], plates: [...recipes.values()] }), 'application/json');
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
    const rows = [['Date', 'Time', 'Meal', 'Plate', 'Calories', 'Protein (g)', 'Carbs (g)', 'Fat (g)', 'Ingredients', 'Note'],
      ...[...meals].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).map(m => { const t = mealTotals(m); return [m.date, m.time, m.meal, m.name, ...MACROS.map(k => t[k]), (m.items || []).map(i => `${i.g} g ${i.name}`).join('; '), m.note]; })];
    download(`plates-${today()}.csv`, '\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n'), 'text/csv');
  }
});
view.addEventListener('input', e => { if (e.target.id === 'search') { query = e.target.value; $('#found').innerHTML = route === 'plates' ? plateList() : ingredientList(); } else if (e.target.id.startsWith('g-')) goalSum(); });
view.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.pref) { prefs[t.dataset.pref] = t.checked; await savePrefs().catch(failed); render(); view.querySelector(`[data-pref="${t.dataset.pref}"]`)?.focus(); }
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
