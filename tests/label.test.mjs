import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findBottles, makeIndex, readAge, readProof } from '../label.js';

const index = makeIndex(JSON.parse(readFileSync(new URL('../data/catalog.json', import.meta.url))));
const top = t => findBottles(t, index).bottles[0]?.name;

test('proof', () => {
  assert.equal(readProof('45% ALC/VOL (90 PROOF)'), 90);
  assert.equal(readProof('Alc. 50,5% by Vol'), 101);
  assert.equal(readProof('BARREL PROOF 750 ML 62.1% ALC/VOL 124.2 PROOF'), 124.2);
  assert.equal(readProof('Est 1870 750ml 80% corn'), null);
  assert.equal(readProof('750 ML'), null);
});
test('age', () => {
  assert.equal(readAge('AGED 12 YEARS'), '12 years'); assert.equal(readAge('aged nine years'), '9 years');
  assert.equal(readAge('over 150 years of history'), ''); assert.equal(readAge('since 1870'), '');
});
test('finds the bottle from messy label words', () => {
  assert.match(top('BUFFALO TRACE Kentucky Straight Bourbon Whiskey 45% ALC/VOL 90 PROOF'), /^Buffalo Trace Bourbon$/);
  assert.match(top('BUFFAL0TRACE\nBUFFALOTRACE distillery 90 proof'), /^Buffalo Trace/);
  assert.match(top('KN0B KNOB CREEK aged 9 years 100 PROOF small batch'), /^Knob Creek/);
  assert.match(top('WILD TURKEY 101 Kentucky straight bourbon 50.5% alc'), /^Wild Turkey/);
  assert.match(top('ELIJAH CRAIG Small Batch 94 proof 1789'), /^Elijah Craig Small Batch/);
  assert.match(top('W.L. WELLER Special Reserve 90 proof'), /^Weller/);
  assert.match(top('Makers Mark handmade 45% alc 90 proof'), /^Maker's Mark$/);
});
test('does not guess from ordinary words', () => {
  for (const t of ['Kentucky straight bourbon whiskey', 'net contents 750 ml government warning', '', 'happy birthday from all of us'])
    assert.deepEqual(findBottles(t, index).bottles.map(b => b.name), [], t);
});
