import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { effectsSource, installEffects } from '../src/effects.js';
import { findProof, proofTimes, proofWarnings } from '../src/proof.js';
import { initProject, loadProject } from '../src/project.js';
import { analyzeStoryboard } from '../src/storyboard.js';

async function film(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'motion-effects-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await initProject(path.join(root, 'film'));
  return loadProject(path.join(root, 'film'));
}

test('proof frames are consecutive, centered on the cut and stay inside the film', () => {
  const manifest = { duration: 10, fps: 60 }, times = proofTimes(manifest, 3, 1.5);
  assert.equal(times.length, 90);
  assert.equal(times[0], 2.25);
  assert.ok(times.includes(3));
  assert.equal(proofTimes(manifest, 0, 1)[0], 0);
  assert.ok(proofTimes(manifest, 9.99, 1).at(-1) < 10);
  assert.equal(proofTimes({ duration: 0.5, fps: 30 }, 0.2, 1).length, 15);
  for (const [at, seconds] of [[10, 1], [-1, 1], [NaN, 1], [3, 0.1], [3, 9], [3, NaN]]) assert.throws(() => proofTimes(manifest, at, seconds));
});

test('one incoming shot can be hardest, and its warning clears once that cut has a proof', async t => {
  const project = await film(t), shot = (from, to, extra) => ({ from, to, name: `s${from}`, action: 'move', ...extra });
  const manifest = { duration: 4, fps: 60 };
  assert.throws(() => analyzeStoryboard({ shots: [shot(0, 2, { hardest: true }), shot(2, 4)] }, manifest), /first one/);
  assert.throws(() => analyzeStoryboard({ shots: [shot(0, 1), shot(1, 2, { hardest: true }), shot(2, 4, { hardest: true })] }, manifest), /only one/);
  assert.throws(() => analyzeStoryboard({ shots: [shot(0, 2), shot(2, 4, { hardest: 'yes' })] }, manifest), /true or false/);
  const board = analyzeStoryboard({ shots: [shot(0, 2), shot(2, 4, { hardest: true })] }, manifest);
  assert.match((await proofWarnings(project, board))[0], /no moving proof/);
  const directory = path.join(project.root, 'reviews/proof-landscape-a');
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, 'report.json'), JSON.stringify({ at: 3, format: 'landscape', createdAt: '2026-01-01' }));
  assert.equal(await findProof(project, 2), null);
  await writeFile(path.join(directory, 'report.json'), JSON.stringify({ at: 2, format: 'landscape', createdAt: '2026-01-01' }));
  assert.deepEqual(await proofWarnings(project, board), []);
});

test('effects installs once, records provenance, and never replaces an edited copy', async t => {
  const project = await film(t), file = path.join(project.root, 'assets/vendor/motion-fx.js');
  assert.equal((await installEffects(project)).installed, false);
  await rm(file);
  assert.equal((await installEffects(project)).installed, true);
  const { assets } = JSON.parse(await readFile(path.join(project.root, 'assets/manifest.json'), 'utf8'));
  assert.equal(assets.filter(a => a.path === 'vendor/motion-fx.js').length, 1);
  await writeFile(file, '// tuned for this film');
  await assert.rejects(installEffects(project), /differs/);
  assert.equal(await readFile(file, 'utf8'), '// tuned for this film');
});

test('the library keeps its licence notices, frames plates inside the image, and has a stable generator', async () => {
  const source = await readFile(effectsSource, 'utf8');
  assert.match(source, /Copyright \(c\) 2026 Leonxlnx/);
  assert.match(source, /permission notice shall be/);
  const context = { gsap: { parseEase: () => u => u } };
  vm.createContext(context); vm.runInContext(source, context);
  const { viewRect, viewAt, random } = context.MotionFX;
  for (const view of [{ x: 0, y: 0, zoom: 1 }, { x: 1, y: 1, zoom: 3 }]) for (const frame of [16 / 9, 9 / 16]) {
    const [x, y, w, h] = viewRect(view, 1.5, frame);
    assert.ok(x - w / 2 >= -1e-9 && x + w / 2 <= 1 + 1e-9 && y - h / 2 >= -1e-9 && y + h / 2 <= 1 + 1e-9);
    assert.ok(Math.abs(w * 1.5 / h - frame) < 1e-9);
  }
  assert.equal(viewAt([{ at: 0, x: 0, y: 0, zoom: 1 }, { at: 2, x: 1, y: 1, zoom: 4 }], 1).zoom, 2);
  const a = random(7), b = random(7);
  assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
});
