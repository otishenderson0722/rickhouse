// Small helpers with no page access, so they can be tested on their own.
const SKIP = new Set(['bourbon', 'whiskey', 'whisky', 'straight', 'kentucky', 'the', 'a', 'and', 'of',
  'year', 'years', 'yr', 'yo', 'old', 'proof', 'aged', 'edition']);

export function words(text) {
  return String(text || '').toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/['’.]/g, '')
    .replace(/\bbottled[\s-]+in[\s-]+bond\b|\bbonded\b/g, 'bib')
    .replace(/(\d+)\s*-?\s*(years?|yrs?|yo|y)\b/g, '$1 ')
    .replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
}

// A wish matches a release when every meaningful word of the wish is in the release name.
export function matches(wish, release) {
  const all = words(wish);
  const need = all.filter(w => !SKIP.has(w));
  const have = new Set(words(release));
  // Only filler ("bourbon") would match nearly everything, so it never matches.
  if (!need.length) return false;
  // A bare number is too loose, so names like "Old 48" have to match in full.
  const list = need.some(w => /[a-z]/.test(w)) ? need : all;
  if (!list.some(w => /[a-z]/.test(w))) return false;
  return list.every(w => have.has(w));
}

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function num(v) {
  const n = parseFloat(String(v ?? '').replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : null;
}

export const money = n => n == null ? '' : '$' + n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });

export function status(fill) {
  return fill >= 100 ? 'Sealed' : fill <= 0 ? 'Empty' : 'Open';
}

const str = (v, max = 4000) => typeof v === 'string' ? v.slice(0, max) : '';
const list = v => Array.isArray(v) ? v.filter(x => typeof x === 'string').map(x => x.slice(0, 60)).slice(0, 60) : [];
const n = v => typeof v === 'number' && Number.isFinite(v) ? v : null;
const id = v => typeof v === 'string' && /^[\w-]{1,60}$/.test(v) ? v : null;

// Checks a backup file and returns only the parts the app understands.
export function readBackup(text) {
  let d;
  try { d = JSON.parse(text); } catch { throw new Error('That file is not a Rickhouse backup.'); }
  if (!d || d.app !== 'rickhouse' || !Array.isArray(d.bottles)) throw new Error('That file is not a Rickhouse backup.');
  const ok = (a, f) => (Array.isArray(a) ? a : []).filter(x => x && id(x.id) && str(x.name).trim()).map(f);
  return {
    bottles: ok(d.bottles, b => ({
      id: b.id, name: str(b.name, 200), distillery: str(b.distillery, 200), store: str(b.store, 200),
      price: n(b.price), proof: n(b.proof), age: str(b.age, 40), owned: b.owned !== false,
      fill: Math.min(100, Math.max(0, n(b.fill) ?? 100)),
      photo: /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(b.photo || '') ? b.photo : '',
      rating: n(b.rating) == null ? null : Math.min(10, Math.max(0, b.rating)),
      nose: list(b.nose), taste: list(b.taste), finish: list(b.finish), words: str(b.words), added: n(b.added) ?? 0,
    })),
    wishes: ok(d.wishes, w => ({ id: w.id, name: str(w.name, 200), added: n(w.added) ?? 0 })),
    releases: ok(d.releases, r => ({
      id: r.id, name: str(r.name, 200), distillery: str(r.distillery, 200), proof: n(r.proof), age: str(r.age, 40),
      price: n(r.price), date: /^\d{4}-\d\d-\d\d$/.test(r.date) ? r.date : '', mine: true,
    })),
    seen: list(d.seen).slice(0, 60),
  };
}
