// Reads the words on a bottle label. Everything runs on the phone; the photo is never uploaded.
import { findBottles, makeIndex } from './label.js';

let engine, index, newest = 0, line = Promise.resolve();
const here = p => new URL(p, import.meta.url).href;

async function start() {
  const { default: Tesseract } = await import('./ocr/tesseract.esm.min.js');
  return Tesseract.createWorker('eng', 1, {
    workerPath: here('ocr/worker.min.js'), corePath: here('ocr'), langPath: here('ocr'),
    workerBlobURL: false, cacheMethod: 'none',
  });
}
async function load() {
  if (!index) {
    const r = await fetch('data/catalog.json');
    if (!r.ok) throw new Error('The bottle list could not load.');
    index = makeIndex(await r.json());
  }
  engine ??= start();
  try { return await engine; } catch (e) { engine = null; throw e; }
}

// Black and white with stretched contrast. `invert` handles light letters on a dark label.
function prepare(img, crop, invert) {
  const [cx, cy, cw, ch] = crop, w0 = img.naturalWidth, h0 = img.naturalHeight;
  const sw = w0 * cw, sh = h0 * ch, k = Math.min(3, 1700 / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.round(sw * k); c.height = Math.round(sh * k);
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, w0 * cx, h0 * cy, sw, sh, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height), p = d.data, count = new Uint32Array(256);
  for (let i = 0; i < p.length; i += 4) { const g = (p[i] * 77 + p[i + 1] * 151 + p[i + 2] * 28) >> 8; p[i] = g; count[g]++; }
  const cut = p.length / 4 * 0.02; let lo = 0, hi = 255;
  for (let n = 0; lo < 254 && (n += count[lo]) < cut;) lo++;
  for (let n = 0; hi > lo + 1 && (n += count[hi]) < cut;) hi--;
  for (let i = 0; i < p.length; i += 4) {
    let g = Math.max(0, Math.min(255, (p[i] - lo) * 255 / (hi - lo)));
    if (invert) g = 255 - g;
    p[i] = p[i + 1] = p[i + 2] = g;
  }
  x.putImageData(d, 0, 0);
  return c;
}

const PASSES = [
  [[0, 0, 1, 1], false, '11'],
  [[0.15, 0.3, 0.7, 0.6], false, '11'],
  [[0.15, 0.3, 0.7, 0.6], true, '11'],
  [[0.1, 0.2, 0.8, 0.7], false, '6'],
];

// One photo at a time. A newer photo, or leaving the form, stops the older one between passes.
export function readLabel(file, progress = () => {}) {
  const mine = ++newest;
  const job = line.then(() => read(file, progress, () => mine !== newest));
  line = job.catch(() => {});
  return job;
}

async function read(file, progress, stopped) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('That photo could not be opened.')); img.src = url; });
    progress(0);
    const worker = await load();
    let text = '', result = { proof: null, age: '', bottles: [] };
    for (let i = 0; i < PASSES.length && !stopped(); i++) {
      const [crop, invert, mode] = PASSES[i];
      await worker.setParameters({ tessedit_pageseg_mode: mode });
      const { data } = await worker.recognize(prepare(img, crop, invert));
      text += '\n' + data.text;
      result = findBottles(text, index);
      progress((i + 1) / PASSES.length);
      const best = result.bottles[0];
      if (best && best.cover > 0.95 && result.proof) break;
    }
    return { ...result, text };
  } finally { URL.revokeObjectURL(url); }
}

// Frees the memory the reader uses once the person leaves the form.
export async function stopReader() {
  if (!engine) return;
  const mine = ++newest;
  await line;
  if (mine !== newest || !engine) return;
  const e = engine; engine = null;
  try { await (await e).terminate(); } catch { /* it never started */ }
}
