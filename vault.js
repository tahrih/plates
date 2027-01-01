'use strict';
/* Everything kept on this device is encrypted. A random key encrypts the records, and the password encrypts that key. */
const Vault = (() => {
  const ROUNDS = 600000, te = new TextEncoder(), td = new TextDecoder();
  let db, key;
  const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const read = k => req(db.transaction('kv').objectStore('kv').get(k));
  const change = fn => new Promise((ok, no) => { const t = db.transaction('kv', 'readwrite'); fn(t.objectStore('kv')); t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); });
  const aes = raw => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  const fromPassword = async (password, salt, rounds) => crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds },
    await crypto.subtle.importKey('raw', te.encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const lockUp = async (k, name, bytes) => { const iv = crypto.getRandomValues(new Uint8Array(12)); return { iv, ct: await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(name) }, k, bytes) }; };
  const openUp = (k, name, box) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: box.iv, additionalData: te.encode(name) }, k, box.ct);
  return {
    async open() {
      const r = indexedDB.open('plates-private', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); db = await req(r);
      return !!(await read('vault'));
    },
    async create(password, remember) {
      const raw = crypto.getRandomValues(new Uint8Array(32)), salt = crypto.getRandomValues(new Uint8Array(16));
      const box = await lockUp(await fromPassword(password, salt, ROUNDS), 'vault', raw); key = await aes(raw);
      await change(s => { s.clear(); s.put({ salt, rounds: ROUNDS, box }, 'vault'); if (remember) s.put(key, 'session'); });
    },
    async unlock(password, remember) {
      const v = await read('vault'), k = await fromPassword(password, v.salt, v.rounds);
      let raw; try { raw = await openUp(k, 'vault', v.box); } catch { return false; }
      key = await aes(raw); if (remember) await change(s => s.put(key, 'session')); return true;
    },
    async resume() { key = await read('session'); return !!key; },
    lock() { return change(s => s.delete('session')); },
    destroy() { key = null; return change(s => s.clear()); },
    async put(entries) {
      const boxes = await Promise.all(entries.map(async ([k, v]) => [k, await lockUp(key, k, te.encode(JSON.stringify(v)))]));
      await change(s => boxes.forEach(([k, b]) => s.put(b, k)));
    },
    del(k) { return change(s => s.delete(k)); },
    async all() {
      const s = db.transaction('kv').objectStore('kv'), [ks, vs] = await Promise.all([req(s.getAllKeys()), req(s.getAll())]);
      return Promise.all(ks.map((k, i) => [k, vs[i]]).filter(([k]) => k !== 'vault' && k !== 'session').map(async ([k, b]) => [k, JSON.parse(td.decode(await openUp(key, k, b)))]));
    },
  };
})();
