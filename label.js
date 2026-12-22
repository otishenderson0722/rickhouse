// Turns the words read from a label into bottle details. No page access, so it can be tested alone.
import { words } from './lib.js';

const FILLER = new Set(['bourbon', 'whiskey', 'whisky', 'straight', 'kentucky', 'the', 'a', 'and', 'of', 'in', 'by', 'with',
  'year', 'years', 'proof', 'aged', 'co', 'company', 'distillery', 'distilling', 'jr']);
const COUNT = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];

// Words that never identify a brand by themselves.
const COMMON = new Set(['barrel', 'single', 'small', 'batch', 'reserve', 'select', 'special', 'cask', 'strength', 'old', 'bib', 'rye', 'american', 'label', 'black', 'double']);

// True when b is a with at most `max` letters changed, added or dropped.
export function near(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1]));
    row = next;
  }
  return row[b.length] <= max;
}

export function readProof(text) {
  const t = text.replace(/,/g, '.');
  const good = n => n >= 80 && n <= 160;
  const proofs = [...t.matchAll(/(\d{2,3}(?:\.\d{1,2})?)[°\s]*(?:U\.?S\.?\s*)?pro[o0]f/gi), ...t.matchAll(/pro[o0]f[\s:.]*(\d{2,3}(?:\.\d{1,2})?)/gi)].map(m => +m[1]).filter(good);
  const abv = [...t.matchAll(/(\d{2}(?:\.\d{1,2})?)\s*%(?!\s*(?:corn|rye|wheat|malt|barley|grain))/gi), ...t.matchAll(/(\d{2}(?:\.\d{1,2})?)\s*(?:alc|abv)/gi)].map(m => +(m[1] * 2).toFixed(2)).filter(good);
  return proofs.find(p => abv.some(a => Math.abs(a - p) < 0.3)) ?? proofs[0] ?? abv[0] ?? null;
}

export function readAge(text) {
  const t = text.toLowerCase();
  const m = t.match(/\b(\d{1,2})\s*-?\s*(?:years?|yrs?)\b/) || t.match(/\baged\s+(?:at least\s+|a minimum of\s+)?(\d{1,2})\b/);
  let n = m ? +m[1] : 0;
  if (!n) { const w = t.match(new RegExp(`\\b(${COUNT.slice(2).join('|')})\\s+years?\\b`)); if (w) n = COUNT.indexOf(w[1]); }
  return n >= 2 && n <= 30 ? `${n} years` : '';
}

// catalog rows are [name, distillery, proof, age]
export function makeIndex(catalog) {
  const seen = new Map();
  const rows = catalog.map(([name, distillery, proof, age]) => {
    const parts = [...new Set(words(name))].filter(w => !FILLER.has(w) && w.length > 1);
    for (const w of parts) seen.set(w, (seen.get(w) || 0) + 1);
    return { name, distillery, proof, age, parts };
  }).filter(r => r.parts.some(w => /[a-z]{3}/.test(w)));
  for (const r of rows) r.weights = r.parts.map(w => Math.log(1 + rows.length / seen.get(w)) * (/^\d+$/.test(w) ? 0.6 : 1));
  return rows;
}

export function findBottles(text, index) {
  const proof = readProof(text), age = readAge(text);
  const single = words(text);
  // Label text is often split oddly ("BUFFALO TRACE" as "BUFFALOTRACE"), so try neighbors joined too.
  const have = new Set([...single, ...single.slice(1).map((w, i) => single[i] + w)]);
  const long = [...have].filter(w => w.length >= 4);
  const known = new Map();
  const hit = w => {
    if (!known.has(w)) {
      let v = have.has(w) ? 1 : 0;
      if (!v && w.length >= 5 && /^[a-z]+$/.test(w)) {
        if (long.some(h => h.length > w.length && h.includes(w))) v = 0.9;
        else if (long.some(h => near(w, h, w.length >= 8 ? 2 : 1))) v = 0.8;
      }
      // Big decorative first letters often get lost: WILD reads as "ILD", TURKEY as "RKEY".
      if (!v && w.length >= 4 && /^[a-z]+$/.test(w) && !COMMON.has(w)) {
        if (have.has(w.slice(1))) v = 0.75;
        else if (w.length >= 6 && long.some(h => h.length >= w.length * 0.6 && w.endsWith(h))) v = 0.65;
      }
      known.set(w, v);
    }
    return known.get(w);
  };
  const found = [];
  for (const r of index) {
    let got = 0, all = 0, brand = 0;
    r.parts.forEach((w, i) => { const v = hit(w); got += v * r.weights[i]; all += r.weights[i]; if (v && w.length > 2 && /[a-z]/.test(w) && i < 2 && !COMMON.has(w)) brand = 1; });
    if (!brand || got < 4) continue;
    const cover = got / all;
    // Both words of a two-word brand are good evidence even if the rest was not readable.
    const both = r.parts.length > 1 && r.parts.slice(0, 2).every(w => hit(w) && !COMMON.has(w) && /^[a-z]{4,}$/.test(w));
    if (cover < (both ? 0.5 : 0.6)) continue;
    let score = cover * 10 + got * 0.35;
    if (proof && r.proof) score += Math.abs(proof - r.proof) <= 1 ? 2 : -1.5;
    if (age && r.age) score += age === r.age ? 1.5 : -2;
    if (!age && r.age) score -= 0.7;
    found.push({ name: r.name, distillery: r.distillery, proof: proof ?? r.proof, age: age || r.age, cover, score });
  }
  found.sort((a, b) => b.score - a.score || a.name.length - b.name.length);
  return { proof, age, bottles: found.slice(0, 4) };
}
