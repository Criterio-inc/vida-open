// Trädklippningens träffytor: krona ger klipp, stam ger krasch, luften runt omkring ingenting.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crownHit, trunkHit } from '../src/treeClip.js';

const tree = { type: 'tree', x: 0, y: 10, z: 0, sx: 1, sy: 1 };
const pine = { type: 'pine', x: 0, y: 10, z: 0, sx: 1, sy: 1 };

test('lövträd: mitt i kronan är en träff', () => {
  assert.equal(crownHit(tree, 0, 14, 0), true);
  assert.equal(crownHit(tree, 2, 14, 0), true);
});

test('lövträd: ovanför och bredvid kronan är ingen träff', () => {
  assert.equal(crownHit(tree, 0, 16.5, 0), false);
  assert.equal(crownHit(tree, 3.5, 14, 0), false);
});

test('lövträd: stammen under kronan är hård, men inte vid sidan om', () => {
  assert.equal(trunkHit(tree, 0, 11, 0), true);
  assert.equal(trunkHit(tree, 1.5, 11, 0), false);
  assert.equal(trunkHit(tree, 0, 14, 0), false);
});

test('gran: konen smalnar uppåt', () => {
  assert.equal(crownHit(pine, 2, 13, 0), true);
  assert.equal(crownHit(pine, 2, 19, 0), false);
  assert.equal(crownHit(pine, 0, 19, 0), true);
  assert.equal(crownHit(pine, 0, 21, 0), false);
});

test('skala följer trädet', () => {
  const big = { ...tree, sx: 2, sy: 2 };
  assert.equal(crownHit(big, 4, 18, 0), true);
  assert.equal(crownHit(tree, 4, 18, 0), false);
});
