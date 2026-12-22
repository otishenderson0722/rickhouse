// Everything the person enters is kept in the phone's own database.
let ready;
function open() {
  return ready ??= new Promise((ok, no) => {
    const r = indexedDB.open('rickhouse', 1);
    r.onupgradeneeded = () => {
      for (const s of ['bottles', 'wishes', 'releases']) r.result.createObjectStore(s, { keyPath: 'id' });
      r.result.createObjectStore('meta');
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { ready = null; no(r.error); };
  });
}
async function run(stores, mode, work) {
  const db = await open();
  return new Promise((ok, no) => {
    const t = db.transaction(stores, mode);
    const req = work(t);
    t.oncomplete = () => ok(req?.result);
    t.onerror = t.onabort = () => no(t.error || new Error('Could not save'));
  });
}
export const all = s => run(s, 'readonly', t => t.objectStore(s).getAll());
export const get = (s, id) => run(s, 'readonly', t => t.objectStore(s).get(id));
export const put = (s, v) => run(s, 'readwrite', t => t.objectStore(s).put(v));
export const del = (s, id) => run(s, 'readwrite', t => t.objectStore(s).delete(id));
export const getMeta = k => run('meta', 'readonly', t => t.objectStore('meta').get(k));
export const setMeta = (k, v) => run('meta', 'readwrite', t => t.objectStore('meta').put(v, k));
export const putMany = data => run(Object.keys(data), 'readwrite', t => {
  for (const [s, rows] of Object.entries(data)) for (const row of rows) t.objectStore(s).put(row);
});
