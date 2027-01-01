'use strict';
/* Saves to a private GitHub repository: data/2027-01.json for each month, data/settings.json, and photos/.
   Also data/ingredients.json (your changes to the starter list) and data/plates.json.
   Each record carries the time it was last changed, and the newest version wins when two devices disagree. */
const Sync = (() => {
  let running = null, again = false, timer;
  const fail = (status, msg) => Object.assign(new Error(msg || 'GitHub ' + status), { status });
  async function gh(path, { method = 'GET', body, raw } = {}) {
    const r = await fetch(`https://api.github.com/repos/${login.repo}${path}`, {
      method, cache: 'no-store', body: body && JSON.stringify(body),
      headers: { Authorization: 'Bearer ' + login.token, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    });
    if (!r.ok) throw fail(r.status === 403 && r.headers.get('x-ratelimit-remaining') === '0' ? 429 : r.status);
    return raw ? r.blob() : r.json();
  }
  const dataURL = blob => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = () => no(f.error); f.readAsDataURL(blob); });
  const b64 = async text => (await dataURL(new Blob([text]))).split(',')[1];
  const orNone = p => p.catch(e => { if (e.status === 404) return null; throw e; });

  async function check() {
    const r = await gh('');
    if (r.private !== true) throw fail('public');
  }
  const forGitHub = m => { const { photo, photoPath, ...rest } = m; return photoPath ? { ...rest, photo: photoPath } : rest; };
  function monthFile(month) {
    const inMonth = x => x.date.startsWith(month), order = (a, b) => (a.date + (a.time || '') + (a.id || '')).localeCompare(b.date + (b.time || '') + (b.id || ''));
    return { meals: meals.filter(inMonth).sort(order).map(forGitHub), days: Object.values(days).filter(inMonth).sort(order), deleted: [...graves.values()].filter(inMonth).sort(order) };
  }
  async function merge(file) {
    const out = [], find = id => meals.find(m => m.id === id) || graves.get(id);
    for (const m of (file.meals || []).map(cleanMeal).filter(Boolean)) {
      const mine = find(m.id); if (mine && mine.updated >= m.updated) continue;
      if (mine?.photoPath === m.photoPath) m.photo = mine?.photo || '';
      graves.delete(m.id); meals = meals.filter(x => x.id !== m.id); meals.push(m); out.push(['m:' + m.id, m]);
    }
    for (const g of (file.deleted || []).map(cleanGrave).filter(Boolean)) {
      const mine = find(g.id); if (mine && mine.updated >= g.updated) continue;
      meals = meals.filter(x => x.id !== g.id); graves.set(g.id, g); out.push(['m:' + g.id, g]);
    }
    for (const d of (file.days || []).map(cleanDay).filter(Boolean)) {
      if ((days[d.date]?.updated || 0) >= d.updated) continue;
      days[d.date] = d; out.push(['d:' + d.date, d]);
    }
    if (out.length) await Vault.put(out);
    return out.length > 0;
  }
  const lists = { ingredients: [() => foods, x => cleanFood(x), 'f:'], plates: [() => recipes, x => cleanRecipe(x), 'r:'] };
  async function mergeList(what, file) {
    const [map, clean, k] = lists[what], out = [];
    for (const x of (file.items || []).map(clean).filter(Boolean)) { if ((map().get(x.id)?.updated || 0) >= x.updated) continue; map().set(x.id, x); out.push([k + x.id, x]); }
    if (out.length) await Vault.put(out); return out.length > 0;
  }
  const listFile = what => ({ items: [...lists[what][0]().values()].sort((a, b) => a.id.localeCompare(b.id)) });
  async function pass() {
    await check();
    let changed = false;
    const list = Object.fromEntries((await orNone(gh('/contents/data')) || []).map(f => [f.name, f.sha]));
    for (const [name, sha] of Object.entries(list)) {
      if (state.shas[name] === sha) continue;
      const isMonth = /^\d{4}-\d\d\.json$/.test(name), what = name.replace('.json', ''), isList = Object.hasOwn(lists, what); if (!isMonth && !isList && name !== 'settings.json') continue;
      let file; try { file = JSON.parse(await (await gh('/contents/data/' + name, { raw: true })).text()); } catch (e) { if (e instanceof SyntaxError) throw fail('broken', name); throw e; }
      if (isMonth) changed = await merge(file) || changed;
      else if (isList) changed = await mergeList(what, file) || changed;
      else if ((+file.updated || 0) > (prefs.updated || 0)) { Object.assign(prefs, cleanPrefs(file)); await Vault.put([['p', prefs]]); changed = true; }
      state.shas[name] = sha; await saveState();
    }
    for (const m of [...meals]) if (m.photo && !m.photoPath && state.dirty[m.date.slice(0, 7)]) {
      const path = `photos/${m.id}-${Date.now()}.jpg`;
      await gh('/contents/' + path, { method: 'PUT', body: { message: 'Add photo', content: m.photo.split(',')[1] } });
      const now = meals.find(x => x.id === m.id);
      if (now && now.photo === m.photo) { now.photoPath = path; await Vault.put([['m:' + now.id, now]]); }
      else { state.trash.push(path); await saveState(); }
    }
    for (const [what, mark] of Object.entries({ ...state.dirty })) {
      const name = what + '.json', { lastBackup, ...shared } = prefs;
      const text = JSON.stringify(what === 'settings' ? shared : lists[what] ? listFile(what) : monthFile(what), null, 2) + '\n';
      const r = await gh('/contents/data/' + name, { method: 'PUT', body: { message: 'Update ' + what, content: await b64(text), ...(list[name] && { sha: list[name] }) } });
      state.shas[name] = r.content.sha; if (state.dirty[what] === mark) delete state.dirty[what];
      await saveState();
    }
    for (const path of [...state.trash]) {
      const f = await orNone(gh('/contents/' + path));
      if (f) await orNone(gh('/contents/' + path, { method: 'DELETE', body: { message: 'Remove photo', sha: f.sha } }));
      state.trash = state.trash.filter(p => p !== path); await saveState();
    }
    if (changed) changedElsewhere();
    let photos = false;
    for (const m of [...meals]) if (m.photoPath && !m.photo) {
      const blob = await orNone(gh('/contents/' + m.photoPath, { raw: true })); if (!blob) continue;
      const photo = 'data:image/jpeg;base64,' + (await dataURL(blob)).split(',')[1], now = meals.find(x => x.id === m.id);
      if (now && now.photoPath === m.photoPath) { now.photo = photo; await Vault.put([['m:' + now.id, now]]); photos = true; }
    }
    if (photos) changedElsewhere();
  }
  async function run() {
    for (let tries = 0; ; tries++) {
      try { await pass(); break; }
      catch (e) { if ((e.status === 409 || e.status === 422) && tries < 3) continue; throw e; } // another device saved first
    }
    state.lastSync = Date.now(); await saveState();
  }
  /* Rejects on failure, so the first sign-in can report it */
  function now() {
    clearTimeout(timer);
    if (running) { again = true; return running; }
    syncStatus('busy');
    running = run().then(() => syncStatus('ok'), e => { syncStatus(e instanceof TypeError ? 'offline' : e.status || 'error'); if (!e.status) console.warn(e); throw e; })
      .finally(() => { running = null; if (again) { again = false; soon(500); } });
    return running;
  }
  const quiet = () => now().catch(() => {});
  function soon(ms = 2500) { clearTimeout(timer); timer = setTimeout(() => login && quiet(), ms); }
  return { now, quiet, soon, check };
})();
