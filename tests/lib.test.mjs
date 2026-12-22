import test from 'node:test';
import assert from 'node:assert/strict';
import { matches, num, readBackup, esc } from '../lib.js';

test('wish list matching', () => {
  const yes = [['Elijah Craig 18 Year', 'Elijah Craig 18YR Single Barrel'], ['EH Taylor', 'E.H. Taylor Jr Barrel Proof'],
    ["Maker's Mark Cellar Aged", "Maker's Mark Cellar Aged"], ['weller', 'Weller Full Proof'], ['Old Fitzgerald BIB', 'Old Fitzgerald Bottled in Bond 12 Year'],
    ['Old Forester 1920', 'Old Forester 1920 Prohibition Style'], ['Old 48', 'Old 48'], ['Elmer T. Lee Single Barrel', 'Elmer T Lee Single Barrel']];
  const no = [['Weller 12 Year', 'Weller Full Proof'], ['bourbon', 'Stagg Bourbon'], ['12 year', 'Old Fitzgerald 12 Year'], ['', 'Stagg'],
    ['Old Forester 1920', 'Old Fitzgerald'], ['Old 48', 'Jim Beam 48'], ['Elijah Craig 18', 'Elijah Craig 12 Year']];
  for (const [w, r] of yes) assert.ok(matches(w, r), `${w} should match ${r}`);
  for (const [w, r] of no) assert.ok(!matches(w, r), `${w} should not match ${r}`);
});
test('prices and proof', () => { assert.equal(num('$1,299.50'), 1299.5); assert.equal(num(''), null); });
test('text is made safe', () => assert.equal(esc('<img src=x onerror="a">'), '&lt;img src=x onerror=&quot;a&quot;&gt;'));
test('backup files are checked', () => {
  assert.throws(() => readBackup('hello')); assert.throws(() => readBackup('{"bottles":[]}'));
  const d = readBackup(JSON.stringify({ app: 'rickhouse', bottles: [{ id: 'a', name: 'X', fill: 400, photo: 'javascript:x', rating: 99, nose: ['Oak', 5] }, { id: '<b>', name: 'Y' }] }));
  assert.equal(d.bottles.length, 1);
  assert.deepEqual([d.bottles[0].fill, d.bottles[0].photo, d.bottles[0].rating, d.bottles[0].nose], [100, '', 10, ['Oak']]);
});
