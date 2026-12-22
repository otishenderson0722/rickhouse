import { esc, matches, money, num, readBackup, status } from './lib.js';
import * as db from './db.js';

const CALENDAR = 'https://www.breakingbourbon.com/release-calendar';
const DAY = 86400000;
const NOTES = {
  nose: ['Vanilla', 'Caramel', 'Oak', 'Honey', 'Brown sugar', 'Maple', 'Cherry', 'Apple', 'Orange', 'Cinnamon',
    'Baking spice', 'Mint', 'Floral', 'Leather', 'Tobacco', 'Corn', 'Nutty', 'Alcohol'],
  taste: ['Caramel', 'Vanilla', 'Toffee', 'Oak', 'Honey', 'Butterscotch', 'Dark chocolate', 'Cherry', 'Dried fruit', 'Citrus',
    'Cinnamon', 'Black pepper', 'Baking spice', 'Rye spice', 'Peanut', 'Pecan', 'Corn', 'Leather'],
  finish: ['Short', 'Medium', 'Long', 'Smooth', 'Warm', 'Hot', 'Dry', 'Sweet', 'Spicy', 'Oaky', 'Creamy', 'Bitter'],
};
const TABS = [
  ['home', 'Home', 'M3 11l9-8 9 8v10h-6v-6H9v6H3z'],
  ['new', 'New', 'M4 6h16v15H4zM4 10h16M8 3v5M16 3v5'],
  ['top', 'Top', 'M12 3l2.8 6 6.2.7-4.6 4.3 1.3 6.5L12 17.3l-5.700 3.200 1.300-6.500L3 9.700l6.200-.7z'],
  ['shelf', 'Shelf', 'M3 20h18M3 11h18M6 11V4h4v7M14 11V6h4v5'],
  ['wish', 'Wish', 'M12 20S4 14.500 4 9a4 4 0 018-1.500A4 4 0 0120 9c0 5.500-8 11-8 11z'],
];
const app = document.getElementById('app');
const $ = (s, el = app) => el.querySelector(s);
const newId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const go = h => { if (location.hash === h) draw(); else location.hash = h; };
// Like go, but swiping back skips the page being left (a finished form, or something just deleted).
const swap = h => { if (location.hash === h) draw(); else location.replace(h); };
const view = { month: '', shelf: 'All', top: 'awards' };
let feed = { releases: [] }, feedFailed = false, awards = { groups: [] };

/* ---------- small pieces of screen ---------- */
const day = s => s ? new Date(s + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
const monthName = m => new Date(m + '-15T12:00').toLocaleDateString('en-US', { month: 'long' }) +
  (m.slice(0, 4) === today().slice(0, 4) ? '' : ' ' + m.slice(0, 4));
const back = (href, text) => `<a class="link" href="${href}">‹ ${esc(text)}</a>`;
const facts = r => [r.proof && `${r.proof} proof`, r.age, r.price != null && money(r.price)].filter(Boolean).join(', ');
const maker = r => r.distillery || (r.supplier ? `Sold by ${r.supplier}` : '');
const chips = (name, list, on) => `<div class="chips scroll">${list.map(([v, t]) =>
  `<button class="chip" data-${name}="${esc(v)}" aria-pressed="${v === on}">${esc(t)}</button>`).join('')}</div>`;
function picture(b) {
  if (b.photo) return `<img class="thumb" src="${esc(b.photo)}" alt="">`;
  const h = 58 * b.fill / 100;
  return `<svg class="bottle" viewBox="0 0 60 98" aria-hidden="true"><rect x="9" y="${91 - h}" width="42" height="${h}" fill="#f0a63a"/><path d="M23 4h14v18c0 6 15 6 15 16v50c0 4-2 6-6 6H14c-4 0-6-2-6-6V38c0-10 15-10 15-16z" fill="none" stroke="#f3ece2" stroke-width="3"/></svg>`;
}
const releaseCard = (r, hit) => `<a class="card${hit ? ' hit' : ''}" href="#/release/${encodeURIComponent(r.id)}">
  <div class="info"><div class="name">${esc(r.name)}</div><div class="sub">${esc(maker(r))}</div><div class="sub">${esc(facts(r))}</div>
  ${r.date ? `<div class="sub">${r.mine ? 'Release date' : 'Listed'}: ${day(r.date)}</div>` : ''}</div>
  ${hit ? '<span class="tag">Wish list</span>' : ''}</a>`;

let toastTimer;
function toast(text) {
  const t = document.getElementById('toast');
  t.textContent = text; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 3000);
}
function ask(text, yes) {
  const d = document.getElementById('ask');
  $('p', d).textContent = text; $('[value=yes]', d).textContent = yes;
  d.returnValue = 'no'; d.showModal();
  return new Promise(ok => {
    d.onclick = e => { if (e.target.value) d.close(e.target.value); };
    d.onclose = () => ok(d.returnValue === 'yes');
  });
}

/* ---------- data ---------- */
async function loadFeed() {
  const [f, a] = await Promise.allSettled(['data/releases.json', 'data/top.json'].map(async u => {
    const r = await fetch(u); if (!r.ok) throw new Error(u); return r.json();
  }));
  feedFailed = f.status === 'rejected';
  if (!feedFailed) feed = f.value;
  if (a.status === 'fulfilled') awards = a.value;
}
const releases = async () => [...feed.releases, ...await db.all('releases')];
async function hits() {
  const [wishes, list] = await Promise.all([db.all('wishes'), releases()]);
  const map = new Map();
  for (const r of list) { const w = wishes.find(w => matches(w.name, r.name)); if (w) map.set(r.id, w); }
  return { wishes, list, map };
}
async function addWish(name, alreadySeen) {
  const wishes = await db.all('wishes');
  if (!wishes.some(w => w.name.toLowerCase() === name.toLowerCase())) await db.put('wishes', { id: newId(), name, added: Date.now() });
  if (alreadySeen) await markSeen([alreadySeen]);
}
async function markSeen(ids) {
  const seen = new Set([...(await db.getMeta('seen') || []), ...ids]);
  const live = new Set((await releases()).map(r => r.id));
  await db.setMeta('seen', [...seen].filter(i => live.has(i)));
}
function shrink(file) {
  return new Promise((ok, no) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 1100 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => { URL.revokeObjectURL(url); no(new Error('That photo could not be opened.')); };
    img.src = url;
  });
}

/* ---------- screens: each returns the page, then an optional function that wires it up ---------- */
const screens = {
  async home() {
    const { wishes, list, map } = await hits();
    const [seen, saved, bottles] = [new Set(await db.getMeta('seen') || []), await db.getMeta('lastBackup'), await db.all('bottles')];
    const found = list.filter(r => map.has(r.id) && !seen.has(r.id));
    const month = today().slice(0, 7);
    const now = list.filter(r => r.date.startsWith(month));
    const phone = /iPhone|iPad|iPod/.test(navigator.userAgent) && !navigator.standalone;
    const late = bottles.length + wishes.length > 0 && (!saved || Date.now() - saved > 30 * DAY);
    return [`<h1>Rickhouse</h1>
      ${phone ? `<div class="note"><div class="name">Put this on your home screen first</div><p>In Safari, tap the Share button, then <b>Add to Home Screen</b>. Then always open Rickhouse from its icon. Bottles you save here in Safari won't move across.</p></div>` : ''}
      ${found.length ? `<section class="alert"><div class="big">On your wish list, now in new releases</div>
        <ul>${found.slice(0, 5).map(r => `<li>${esc(r.name)}</li>`).join('')}${found.length > 5 ? `<li>and ${found.length - 5} more</li>` : ''}</ul>
        <a class="btn" href="${found.length === 1 ? '#/release/' + encodeURIComponent(found[0].id) : '#/new/wish'}">See ${found.length === 1 ? 'the release' : 'them'}</a>
        <button class="btn line" id="hide">Hide this</button></section>` : ''}
      ${late ? `<div class="note"><div class="name">${saved ? 'Time for a backup' : 'You have no backup yet'}</div><p>Your bottles are saved only on this phone.</p><a class="btn line" href="#/backup">Back up now</a></div>` : ''}
      <h2>New this month</h2>
      ${now.slice(0, 3).map(r => releaseCard(r, map.has(r.id))).join('') || `<p class="muted">${feedFailed ? 'The release list could not load. Check your signal and open the app again.' : 'Nothing listed yet this month.'}</p>`}
      <a class="link" href="#/new">See all new releases ›</a>
      <a class="btn" href="#/add">Add a bottle</a>
      <a class="link" href="#/backup">Back up my data ›</a>`,
    () => { $('#hide')?.addEventListener('click', async () => { await markSeen(found.map(r => r.id)); draw(); }); }];
  },

  async new(arg) {
    const { list, map } = await hits();
    const months = [...new Set(list.map(r => r.date.slice(0, 7)).filter(Boolean))].sort();
    if (arg === 'wish') view.month = 'wish';
    const pick = [['wish', 'On my wish list'], ...months.map(m => [m, monthName(m)])];
    if (!pick.some(p => p[0] === view.month)) view.month = months.includes(today().slice(0, 7)) ? today().slice(0, 7) : months.at(-1) || 'wish';
    const show = (view.month === 'wish' ? list.filter(r => map.has(r.id)) : list.filter(r => r.date.startsWith(view.month)))
      .sort((a, b) => map.has(b.id) - map.has(a.id) || a.name.localeCompare(b.name));
    return [`<h1>New releases</h1>${chips('month', pick, view.month)}
      <a class="btn" href="${CALENDAR}" target="_blank" rel="noopener">Open Breaking Bourbon calendar</a>
      <a class="btn line" href="#/addrelease">Add a release myself</a>
      ${show.map(r => releaseCard(r, map.has(r.id))).join('') || `<p class="muted">${feedFailed ? 'The release list could not load. Check your signal and open the app again.' : 'Nothing here yet.'}</p>`}
      <p class="sub">${feed.checked ? `Last checked ${day(feed.checked)}. ` : ''}From Iowa's public liquor price list, which updates about once a month. Dates and prices are Iowa's, so your store may differ. Some bottles are older ones being listed again. Data: <a class="muted" href="https://catalog.data.gov/dataset/iowa-liquor-products" target="_blank" rel="noopener">Iowa Liquor Products</a>, <a class="muted" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>, shortened and tidied.</p>`,
    () => {
      app.querySelectorAll('[data-month]').forEach(b => b.onclick = () => { view.month = b.dataset.month; go('#/new'); });
      $('[data-month][aria-pressed=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
    }];
  },

  async release(id) {
    const { list, map } = await hits();
    const r = list.find(x => x.id === id);
    if (!r) return [`${back('#/new', 'New releases')}<h1>Not found</h1><p>This release is no longer on the list.</p>`];
    const row = (t, v) => v ? `<div><dt>${t}</dt><dd>${esc(v)}</dd></div>` : '';
    const wish = map.get(id);
    return [`${back('#/new', 'New releases')}<h1>${esc(r.name)}</h1>
      <dl>${row('Distillery', r.distillery)}${row('Supplier', r.supplier)}${row('Proof', r.proof)}${row('Age', r.age)}${row(r.mine ? 'Price' : 'Iowa price', r.price != null && money(r.price))}${row('Size', r.size && r.size + ' ml')}${row(r.mine ? 'Release date' : 'Listed in Iowa', day(r.date))}</dl>
      ${wish ? `<p class="muted">On your wish list as “${esc(wish.name)}”.</p>` : '<button class="btn" id="want">Add to my wish list</button>'}
      <button class="btn line" id="have">I bought it, add to my shelf</button>
      ${r.mine ? '<button class="btn danger" id="del">Delete this release</button>' : ''}`,
    async () => {
      if (wish) await markSeen([id]);
      $('#want')?.addEventListener('click', async () => { await addWish(r.name, id); toast('Added to your wish list'); draw(); });
      $('#have').onclick = () => { draft = { name: r.name, distillery: r.distillery || '', proof: r.proof, age: r.age, price: r.price }; go('#/add'); };
      $('#del')?.addEventListener('click', async () => { if (await ask('Delete this release?', 'Delete')) { await db.del('releases', id); swap('#/new'); } });
    }];
  },

  async addrelease() {
    return [`${back('#/new', 'New releases')}<h1>Add a release</h1><form>
      <label class="f">Bourbon name<input name="name" required maxlength="200" autocomplete="off"></label>
      <label class="f">Distillery<input name="distillery" maxlength="200" autocomplete="off"></label>
      <div class="row"><label class="f">Proof<input name="proof" inputmode="decimal"></label><label class="f">Age<input name="age" maxlength="40" placeholder="8 years"></label></div>
      <div class="row"><label class="f">Price<input name="price" inputmode="decimal" placeholder="$"></label><label class="f">Release date<input name="date" type="date" required value="${today()}"></label></div>
      <button class="btn">Save release</button></form>`,
    () => onSubmit(async f => {
      await db.put('releases', { id: newId(), name: f.name.trim(), distillery: f.distillery.trim(), proof: num(f.proof), age: f.age.trim(), price: num(f.price), date: f.date, mine: true });
      view.month = f.date.slice(0, 7); toast('Release saved'); swap('#/new');
    })];
  },

  async top() {
    const rated = (await db.all('bottles')).filter(b => b.rating != null).sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name));
    const mine = view.top === 'mine', wanted = new Set((await db.all('wishes')).map(w => w.name.toLowerCase()));
    return [`<h1>Highly rated</h1>${chips('top', [['awards', 'Award winners'], ['mine', 'My top rated']], view.top)}
      ${mine ? `${rated.map(bottleCard).join('') || '<p class="muted">Rate a bourbon and it shows up here, best first.</p>'}<a class="btn" href="#/tried">Rate a bourbon I tried</a>`
        : awards.groups.map((g, i) => `<h2>${esc(g.title)} ${g.year}</h2><p class="sub">${esc(g.about)}. <a class="muted" href="${esc(g.source)}" target="_blank" rel="noopener">Source</a></p>
        ${g.items.map((x, j) => `<div class="card"><div class="info"><div class="name">${esc(x.name)}</div><div class="sub">${esc(x.award)}${x.score ? `, ${x.score} points` : ''}</div><div class="sub">${esc([x.distillery, x.proof && x.proof + ' proof', x.age].filter(Boolean).join(', '))}</div></div>
        <button class="btn line small" data-want="${i},${j}" aria-label="Add ${esc(x.name)} to my wish list" ${wanted.has(x.name.toLowerCase()) ? 'disabled>On list' : '>Want it'}</button></div>`).join('')}`).join('') || '<p class="muted">The awards list could not load. Check your signal and open the app again.</p>'}`,
    () => {
      app.querySelectorAll('[data-top]').forEach(b => b.onclick = () => { view.top = b.dataset.top; draw(); });
      app.querySelectorAll('[data-want]').forEach(b => b.onclick = async () => {
        const [i, j] = b.dataset.want.split(',');
        await addWish(awards.groups[i].items[j].name); b.textContent = 'On list'; b.disabled = true; toast('Added to your wish list');
      });
    }];
  },

  async shelf() {
    const list = (await db.all('bottles')).sort((a, b) => a.name.localeCompare(b.name));
    const own = list.filter(b => b.owned), v = view.shelf;
    const show = v === 'Tried' ? list.filter(b => !b.owned) : own.filter(b => v === 'All' || status(b.fill) === v);
    const paid = own.reduce((s, b) => s + (b.price || 0), 0);
    return [`<h1>My shelf</h1><p class="muted">${own.length} bottle${own.length === 1 ? '' : 's'}${paid ? `, ${money(Math.round(paid * 100) / 100)} paid` : ''}</p>
      ${chips('shelf', [['All', 'All'], ['Open', 'Open'], ['Sealed', 'Sealed'], ['Empty', 'Empty'], ['Tried', 'Tried, not owned']], v)}
      <a class="btn" href="${v === 'Tried' ? '#/tried' : '#/add'}">${v === 'Tried' ? 'Rate a bourbon I tried' : 'Add a bottle'}</a>
      ${show.map(bottleCard).join('') || `<p class="muted">${list.length ? 'Nothing here.' : 'Your shelf is empty. Add your first bottle.'}</p>`}`,
    () => app.querySelectorAll('[data-shelf]').forEach(b => b.onclick = () => { view.shelf = b.dataset.shelf; draw(); })];
  },

  async bottle(id) {
    const b = await db.get('bottles', id);
    if (!b) return [`${back('#/shelf', 'My shelf')}<h1>Not found</h1>`];
    const row = (t, v) => v ? `<div><dt>${t}</dt><dd>${esc(v)}</dd></div>` : '';
    return [`${back('#/shelf', 'My shelf')}<h1>${esc(b.name)}</h1>
      ${b.photo ? `<img class="hero" src="${esc(b.photo)}" alt="Photo of ${esc(b.name)}">` : ''}
      ${b.owned ? `<label class="f"><span id="fl">How full: ${b.fill}%, ${status(b.fill).toLowerCase()}</span><input id="fill" type="range" min="0" max="100" step="5" value="${b.fill}"></label>` : ''}
      <a class="btn" href="#/rate/${id}">${b.rating == null ? 'Rate this bourbon' : 'Change my rating'}</a>
      <dl>${row('My rating', b.rating != null && b.rating + ' / 10')}${row('Nose', b.nose.join(', '))}${row('Taste', b.taste.join(', '))}${row('Finish', b.finish.join(', '))}${row('My words', b.words)}${row('Distillery', b.distillery)}${row('Proof', b.proof)}${row('Age', b.age)}${row('I paid', b.price != null && money(b.price))}${row('Bought at', b.store)}${row('Added', new Date(b.added).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }))}</dl>
      <a class="btn line" href="#/edit/${id}">Edit details or photo</a><button class="btn danger" id="del">Delete</button>`,
    () => {
      const f = $('#fill');
      if (f) {
        f.oninput = () => { $('#fl').textContent = `How full: ${f.value}%, ${status(+f.value).toLowerCase()}`; };
        f.onchange = safely(async () => { b.fill = +f.value; await db.put('bottles', b); toast('Saved'); });
      }
      $('#del').onclick = safely(async () => {
        if (await ask(`Delete ${b.name}, with its photo and notes? This can't be undone.`, 'Delete')) { await db.del('bottles', id); toast('Deleted'); swap('#/shelf'); }
      });
    }];
  },

  add: () => bottleForm(null, true),
  tried: () => bottleForm(null, false),
  edit: async id => bottleForm(await db.get('bottles', id), true),

  async rate(id) {
    const b = await db.get('bottles', id);
    if (!b) return [`${back('#/shelf', 'My shelf')}<h1>Not found</h1>`];
    const part = (k, t) => {
      const all = [...NOTES[k], ...b[k].filter(x => !NOTES[k].includes(x))];
      return `<fieldset style="border:0;margin:0;padding:0" class="f"><legend><h2 style="color:var(--text);margin-bottom:8px">${t}</h2></legend><div class="chips" data-part="${k}">${all.map(x => noteChip(x, b[k].includes(x))).join('')}</div>
        <div class="row" style="margin-top:6px"><input data-own="${k}" aria-label="Type another ${t.toLowerCase()} note" placeholder="Type another" maxlength="60" enterkeyhint="done" autocomplete="off"><button type="button" class="btn line small" data-addown="${k}">Add</button></div></fieldset>`;
    };
    const start = b.rating ?? 7;
    return [`${back('#/bottle/' + id, 'Back')}<h1>Rate this bourbon</h1><p class="muted">${esc(b.name)}</p><form>
      <div class="row" style="align-items:center"><output class="score" style="flex:none;font-size:54px;min-width:74px">${start.toFixed(1)}</output><input name="rating" type="range" min="0" max="10" step="0.5" value="${start}" aria-label="My rating out of 10"></div>
      ${part('nose', 'Nose')}${part('taste', 'Taste')}${part('finish', 'Finish')}
      <label class="f">My own words<textarea name="words" maxlength="4000">${esc(b.words)}</textarea></label>
      <button class="btn">Save my rating</button></form>`,
    () => {
      $('[name=rating]').oninput = e => { $('output').textContent = (+e.target.value).toFixed(1); };
      app.querySelectorAll('[data-part]').forEach(d => d.onclick = e => {
        const c = e.target.closest('.chip'); if (c) c.setAttribute('aria-pressed', c.getAttribute('aria-pressed') !== 'true');
      });
      const addOwn = k => {
        const i = $(`[data-own=${k}]`), v = i.value.trim(), box = $(`[data-part=${k}]`);
        if (!v) return;
        const had = [...box.children].find(c => c.textContent.toLowerCase() === v.toLowerCase());
        if (had) had.setAttribute('aria-pressed', 'true'); else box.insertAdjacentHTML('beforeend', noteChip(v, true));
        i.value = '';
      };
      app.querySelectorAll('[data-addown]').forEach(x => x.onclick = () => addOwn(x.dataset.addown));
      app.querySelectorAll('[data-own]').forEach(x => x.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); addOwn(x.dataset.own); } });
      onSubmit(async f => {
        for (const k of ['nose', 'taste', 'finish']) {
          addOwn(k); b[k] = [...$(`[data-part=${k}]`).children].filter(c => c.getAttribute('aria-pressed') === 'true').map(c => c.textContent);
        }
        b.rating = +f.rating; b.words = f.words.trim();
        await db.put('bottles', b); toast('Rating saved'); swap('#/bottle/' + id);
      });
    }];
  },

  async wish() {
    const { wishes, list, map } = await hits();
    wishes.sort((a, b) => b.added - a.added);
    return [`<h1>Wish list</h1><p class="muted">Bottles I'm hunting for</p>
      <form><label class="f">Bourbon name<input name="name" required maxlength="200" autocomplete="off" placeholder="Weller 12 Year"></label><button class="btn">Add to wish list</button></form>
      ${wishes.map(w => {
        const n = list.filter(r => matches(w.name, r.name));
        return `<div class="card${n.length ? ' hit' : ''}" style="flex-wrap:wrap"><div class="info"><div class="name">${esc(w.name)}</div><div class="sub">${n.length ? 'In new releases now' : 'Not seen yet'}</div></div>
          ${n.length ? `<a class="btn small" href="${n.length === 1 ? '#/release/' + encodeURIComponent(n[0].id) : '#/new/wish'}">See it</a>` : ''}
          <div class="row" style="flex-basis:100%"><button class="btn line small" data-got="${w.id}">Got it</button><button class="btn line small" data-drop="${w.id}" aria-label="Remove ${esc(w.name)}">Remove</button></div></div>`;
      }).join('') || '<p class="muted">Nothing here yet.</p>'}
      <p class="sub">Tap Got it when you buy one, and it moves to your shelf. A short name like “Weller” finds every Weller.</p>`,
    () => {
      onSubmit(async f => { await addWish(f.name.trim()); toast('Added to your wish list'); draw(); });
      app.querySelectorAll('[data-got]').forEach(b => b.onclick = () => {
        const w = wishes.find(x => x.id === b.dataset.got); draft = { name: w.name, wish: w.id }; go('#/add');
      });
      app.querySelectorAll('[data-drop]').forEach(b => b.onclick = safely(async () => {
        const w = wishes.find(x => x.id === b.dataset.drop);
        if (await ask(`Remove ${w.name} from your wish list?`, 'Remove')) { await db.del('wishes', w.id); draw(); }
      }));
    }];
  },

  async backup() {
    const saved = await db.getMeta('lastBackup');
    // Made ahead of time, because the iPhone share sheet must open right when the button is tapped.
    const [bottles, wishes, own, seen] = [await db.all('bottles'), await db.all('wishes'), await db.all('releases'), await db.getMeta('seen') || []];
    const file = new File([JSON.stringify({ app: 'rickhouse', version: 1, made: new Date().toISOString(), bottles, wishes, releases: own, seen })],
      `rickhouse-backup-${today()}.json`, { type: 'application/json' });
    const ago = saved && Math.floor((Date.now() - saved) / DAY);
    return [`${back('#/home', 'Home')}<h1>Back up my data</h1><p class="muted">Everything is saved on this phone only, so keep a copy somewhere safe.</p>
      <div class="note"><div class="name">${saved ? `Last backup: ${ago === 0 ? 'today' : ago === 1 ? 'yesterday' : ago + ' days ago'}` : 'No backup yet'}</div><div class="sub">${bottles.length} bourbons, ${wishes.length} on the wish list</div></div>
      <button class="btn" id="save">Save a backup file</button>
      <p class="muted">On iPhone, choose <b>Save to Files</b>, then <b>iCloud Drive</b>. The file holds your bottles, photos, ratings and wish list.</p>
      <h2>New phone, or lost data?</h2>
      <label class="photo" style="min-height:60px;border-style:solid">Bring back a backup<input type="file" id="load" accept=".json,application/json"></label>
      <p class="muted">Pick your backup file. Nothing already in the app is removed.</p>`,
    () => {
      $('#save').onclick = safely(async () => {
        if (navigator.canShare?.({ files: [file] })) {
          try { await navigator.share({ files: [file] }); } catch (e) { if (e.name === 'AbortError') return; throw e; }
        } else {
          const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        }
        await db.setMeta('lastBackup', Date.now()); toast('Backup made'); draw();
      });
      $('#load').onchange = safely(async e => {
        const f = e.target.files[0]; if (!f) return;
        e.target.disabled = true;
        try {
          const d = readBackup(await f.text());
          if (!await ask(`Bring back ${d.bottles.length} bourbons and ${d.wishes.length} wish list items? If a bottle is in both places, the backup's version is kept.`, 'Bring back')) return;
          await db.putMany({ bottles: d.bottles, wishes: d.wishes, releases: d.releases });
          await markSeen(d.seen); toast('Your data is back'); go('#/shelf');
        } finally { e.target.disabled = false; e.target.value = ''; }
      });
    }];
  },
};

const noteChip = (t, on) => `<button type="button" class="chip" aria-pressed="${on}">${esc(t)}</button>`;
const bottleCard = b => `<a class="card" href="#/bottle/${b.id}">${picture(b)}<div class="info"><div class="name">${esc(b.name)}</div>
  <div class="sub">${esc([b.price != null && money(b.price), b.store].filter(Boolean).join(', ') || b.distillery)}</div>
  <div class="sub">${b.owned ? `${b.fill}% full` : 'Tried, not owned'}</div></div>${b.rating != null ? `<span class="score">${b.rating.toFixed(1)}</span>` : ''}</a>`;

let draft = null;
async function bottleForm(b, owned) {
  const from = b || draft || {}; const wish = draft?.wish; draft = null;
  const editing = !!b;
  b ??= { id: newId(), name: '', distillery: '', store: '', price: null, proof: null, age: '', owned, fill: 100, photo: '', rating: null, nose: [], taste: [], finish: [], words: '', added: Date.now(), ...from };
  delete b.wish;
  let photo = b.photo;
  const v = k => esc(b[k] ?? '');
  return [`${back(editing ? '#/bottle/' + b.id : '#/shelf', editing ? 'Back' : 'My shelf')}<h1>${editing ? 'Edit bottle' : owned ? 'Add a bottle' : 'A bourbon I tried'}</h1><form>
    <label class="photo"><span id="pic" style="display:contents">${photo ? `<img src="${esc(photo)}" alt="Bottle photo">` : ''}</span><span>Snap the label to fill in details</span><input type="file" accept="image/*" id="scan"></label>
    <div id="read" class="note" role="status" hidden></div>
    <label class="btn line pick"><span id="pt">${photo ? 'Change photo only' : 'Add a photo only'}</span><input type="file" accept="image/*" id="ph"></label>
    <label class="f">Bourbon name<input name="name" required maxlength="200" autocomplete="off" value="${v('name')}"></label>
    <label class="f">Distillery<input name="distillery" maxlength="200" autocomplete="off" value="${v('distillery')}"></label>
    <div class="row"><label class="f">Proof<input name="proof" inputmode="decimal" value="${v('proof')}"></label><label class="f">Age<input name="age" maxlength="40" placeholder="8 years" value="${v('age')}"></label></div>
    <label class="check"><input type="checkbox" name="owned" ${b.owned ? 'checked' : ''}>I own this bottle</label>
    <div id="own" style="display:${b.owned ? 'flex' : 'none'};flex-direction:column;gap:16px">
    <div class="row"><label class="f">Price I paid<input name="price" inputmode="decimal" placeholder="$" value="${v('price')}"></label><label class="f">Where I bought it<input name="store" maxlength="200" value="${v('store')}"></label></div>
    <label class="f"><span id="fl">How full: ${b.fill}%, ${status(b.fill).toLowerCase()}</span><input name="fill" type="range" min="0" max="100" step="5" value="${b.fill}"></label></div>
    <button class="btn">${b.owned || editing ? 'Save' : 'Save and rate it'}</button></form>`,
  () => {
    let loading = Promise.resolve();
    const setPhoto = f => {
      $('#pt').textContent = 'Getting the photo ready…';
      return loading = shrink(f).then(p => { photo = p; if (!$('#pic')) return; $('#pic').innerHTML = `<img src="${p}" alt="Bottle photo">`; $('#pt').textContent = 'Change photo only'; },
        err => { if ($('#pt')) $('#pt').textContent = photo ? 'Change photo only' : 'Add a photo only'; toast(err.message); });
    };
    $('#ph').onchange = safely(async e => { const f = e.target.files[0]; if (f) await setPhoto(f); });
    // Label reading only fills boxes that are empty or that an earlier reading filled.
    const box = $('#read'), filled = {};
    const fill = d => {
      for (const k of ['name', 'distillery', 'proof', 'age']) {
        const i = $(`[name=${k}]`), old = i.value.trim();
        if (old && old !== filled[k]) continue;
        i.value = filled[k] = String(d[k] ?? '');
      }
    };
    let scans = 0;
    $('#scan').onchange = safely(async e => {
      const f = e.target.files[0]; if (!f) return;
      const mine = ++scans, here = () => mine === scans && box.isConnected;
      e.target.value = '';
      await setPhoto(f);
      if (!here()) return;
      box.hidden = false; box.textContent = 'Reading the label… The first time can take a minute.';
      let d;
      try { d = await (await import('./scan.js')).readLabel(f, p => { if (p && here()) box.textContent = `Reading the label… ${Math.round(p * 100)}%`; }); }
      catch (err) { console.error(err); if (here()) box.textContent = 'The label reader could not start. Check your signal and try again, or type the details in.'; return; }
      if (!here()) return;
      const best = d.bottles[0];
      if (!best && !d.proof && !d.age) { box.textContent = "I couldn't read that label. Try again closer, straight on and without glare, or type the details in."; box.scrollIntoView({ block: 'center' }); return; }
      fill(best || { proof: d.proof, age: d.age });
      box.innerHTML = best ? `<div class="name">Please check these details</div><p class="sub">${d.proof ? '' : "I couldn't read the proof, so I used the usual one for this bottle. "}Not the right bottle? Tap another match, or type over it.</p><div class="chips">${d.bottles.map((x, i) => `<button type="button" class="chip" data-hit="${i}" aria-pressed="${!i}">${esc(x.name)}</button>`).join('')}</div>`
        : '<div class="name">I found part of it</div><p class="sub">Please type the name, and check the rest.</p>';
      box.scrollIntoView({ block: 'center' });
      box.querySelectorAll('[data-hit]').forEach(c => c.onclick = () => {
        fill(d.bottles[c.dataset.hit]);
        box.querySelectorAll('[data-hit]').forEach(o => o.setAttribute('aria-pressed', o === c));
      });
    });
    $('[name=owned]').onchange = e => { $('#own').style.display = e.target.checked ? 'flex' : 'none'; };
    $('[name=fill]').oninput = e => { $('#fl').textContent = `How full: ${e.target.value}%, ${status(+e.target.value).toLowerCase()}`; };
    onSubmit(async f => {
      await loading;
      Object.assign(b, { name: f.name.trim(), distillery: f.distillery.trim(), proof: num(f.proof), age: f.age.trim(), owned: !!f.owned, price: num(f.price), store: f.store.trim(), fill: +f.fill, photo });
      await db.put('bottles', b);
      if (wish) await db.del('wishes', wish);
      navigator.storage?.persist?.();
      toast('Saved'); swap(!b.owned && b.rating == null ? '#/rate/' + b.id : '#/bottle/' + b.id);
    });
  }];
}

/* ---------- plumbing ---------- */
function problem(e) {
  console.error(e);
  toast(e?.name === 'QuotaExceededError' ? 'Your phone is out of space, so this was not saved.' : e?.message || 'Something went wrong. Please try again.');
}
const safely = fn => async (...a) => { try { await fn(...a); } catch (e) { problem(e); } };
function onSubmit(fn) {
  const form = $('form'); let busy = false;
  form.onsubmit = async e => {
    e.preventDefault(); if (busy) return; busy = true;
    const f = Object.fromEntries(new FormData(form));
    try { if (f.name !== undefined && !f.name.trim()) { toast('Please type a name first'); return; } await fn(f); }
    catch (err) { problem(err); } finally { busy = false; }
  };
}

let turn = 0, last = '';
async function draw() {
  const mine = ++turn, [name = 'home', arg = ''] = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const screen = Object.hasOwn(screens, name) ? name : 'home';
  try {
    const [html, wire] = await screens[screen](decodeURIComponent(arg));
    if (mine !== turn) return;
    app.innerHTML = html;
    const tab = { release: 'new', addrelease: 'new', bottle: 'shelf', add: 'shelf', tried: 'shelf', edit: 'shelf', rate: 'shelf', backup: 'home' }[screen] || screen;
    document.getElementById('tabs').innerHTML = TABS.map(([k, t, d]) => `<a href="#/${k}" ${k === tab ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>${t}</a>`).join('');
    if (!$('#scan')) import('./scan.js').then(m => m.stopReader(), () => {});
    if (location.hash !== last) { last = location.hash; scrollTo(0, 0); app.focus({ preventScroll: true }); }
    await wire?.();
  } catch (e) {
    console.error(e);
    app.innerHTML = '<h1>Something went wrong</h1><p>Close the app and open it again. If you are in Private Browsing, the app cannot save, so use a normal window.</p>';
  }
}
addEventListener('hashchange', draw);
let loadedAt = Date.now();
document.addEventListener('visibilitychange', async () => {
  // Coming back after a while: get the latest list, but never redraw over a half-filled form.
  if (document.hidden || Date.now() - loadedAt < 3600000) return;
  loadedAt = Date.now(); await loadFeed(); if (!$('form')) draw();
});
loadFeed().then(draw);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
