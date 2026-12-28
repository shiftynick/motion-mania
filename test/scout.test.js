import assert from 'node:assert/strict';
import test from 'node:test';
import { scoutPicks, scoutRows } from '../src/scout.js';
import { critiqueTemplate } from '../src/storyboard.js';

test('scout ranks by movement and edge distance separately, deduplicates neighbors and bounds the evidence', () => {
  const subjects = Array.from({ length: 100 }, (_, index) => ({
    name: 'box ' + index, index,
    fastest: { frame: index, at: index / 20, stepPx: index + 1 },
    tightest: { frame: index, at: index / 20, marginPx: index, edge: 'top' },
    overflow: { frame: 50, at: 2.5, marginPx: -(index + 1), edge: 'right' },
  }));
  const scan = scoutPicks(subjects, 100, 20);
  assert.equal(scan.fastest.subject, 'box 99');
  assert.equal(scan.tightest.subject, 'box 0');
  assert.equal(scan.overflow.marginPx, -100);
  assert.equal(scan.picks.length, 5);
  assert.deepEqual(scan.at, [0, 0.05, 0.1, 2.45, 2.5, 2.55, 4.85, 4.9, 4.95]);
  const critique = critiqueTemplate(null, 'vertical', { scout: { ...scan, contact: 'review/scout.png', warnings: [], scope: 'Measured.' } });
  assert.match(critique, /scout.png/);
  assert.match(critique, /4.95s \(frame 99\).*box 99.*100 px\/frame/);
});

test('a stationary subject has no fastest frame, including in a one-frame film', () => {
  const scan = scoutPicks([{ name: '#title', index: 0, tightest: { frame: 0, at: 0, marginPx: 5 } }], 1, 30);
  assert.equal(scan.fastest, null);
  assert.equal(scan.overflow, null);
  assert.deepEqual(scan.at, [0]);
});

test('every finding is the center of its own row, including at the two film boundaries', () => {
  const picks = [{ frame: 0 }, { frame: 1 }, { frame: 1 }, { frame: 2 }];
  const scan = { picks, fps: 30, framesScanned: 3 };
  const images = [0, 0.033333, 0.066667].map(time => ({ time }));
  const grid = scoutRows(scan, images);
  assert.deepEqual(grid.map(c => c?.index ?? null), [null, 0, 1, 0, 1, 2, 0, 1, 2, 1, 2, null]);
  assert.deepEqual(grid.filter(c => c?.pick).map(c => c.pick), picks);
  assert.throws(() => scoutRows(scan, images.slice(0, 2)), /Missing scout evidence/);
});
