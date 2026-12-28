import test from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { proof, snapshot, verify } from '../../src/operations.js';
import { initProject, loadProject, withBuild } from '../../src/project.js';
import { scoutBuild } from '../../src/scout.js';

test('image transitions start on the outgoing picture, finish on the incoming one, and survive audio and reverse seeks', { timeout: 240_000 }, async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'motion-fx-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const film = path.join(root, 'film');
  await initProject(film);
  const manifest = JSON.parse(await readFile(path.join(film, 'motion.json'), 'utf8'));
  await writeFile(path.join(film, 'motion.json'), JSON.stringify({ ...manifest, duration: 5, fps: 30, formats: { landscape: { width: 320, height: 180 } } }));
  for (const [name, background] of [['a', '#c02020'], ['b', '#2020c0']]) await sharp({ create: { width: 480, height: 270, channels: 3, background } }).png().toFile(path.join(film, `assets/${name}.png`));
  await writeFile(path.join(film, 'src/index.html'), `<!doctype html><html><head><meta charset="utf-8"><title>fx</title><style>html,body{margin:0;background:#000}#film{position:relative;width:100%;height:100%}img{position:absolute;width:1px;height:1px;opacity:0}canvas{position:absolute;inset:0}</style></head><body><main id="film" data-composition-id="fx" data-width="__WIDTH__" data-height="__HEIGHT__" data-duration="__DURATION__" data-fps="__FPS__"><img id="a" src="assets/a.png" alt=""><img id="b" src="assets/b.png" alt=""><canvas id="c" width="320" height="180"></canvas><audio id="score" src="assets/score.wav" data-start="0" data-duration="5" data-track-index="1"></audio></main><script src="assets/vendor/gsap.min.js"></script><script src="assets/vendor/motion-fx.js"></script><script src="scene.js"></script></body></html>`);
  await writeFile(path.join(film, 'src/scene.js'), `const tl = gsap.timeline({ paused: true });
MotionFX.plates(tl, '#c', { fps: 30, duration: 5, plates: [{ image: '#a' }, ...['front', 'bands', 'split', 'coarse'].map((effect, i) => ({ image: i % 2 ? '#a' : '#b', enter: { effect, at: i + 1, duration: 0.5 } }))] });
window.__timelines = { fx: tl };`);
  await writeFile(path.join(film, 'storyboard.json'), JSON.stringify({ shots: [{ from: 0, to: 1, name: 'A', action: 'Hold' }, { from: 1, to: 5, name: 'B', action: 'Change', hardest: true }] }));
  const project = await loadProject(film);
  // Uploading a local image to a WebGL texture requires a single origin.
  const scan = await withBuild(project, 'landscape', build => scoutBuild(build, project.manifest, 'landscape', { selector: '#c' }));
  assert.equal(scan.tightest.marginPx, 0);
  assert.equal(scan.subjects[0].visibleFrames, 150);
  assert.deepEqual(scan.warnings, []);
  // Start each check in a fresh session on a cut, where the first texture upload happens.
  const middle = async time => withBuild(project, 'landscape', async build => {
    const [frame] = await snapshot(build, path.join(root, `shot-${time}`), [time]);
    const { data } = await sharp(frame.path).extract({ left: 20, top: 90, width: 1, height: 1 }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    return data[0] > data[2] ? 'red' : 'blue';
  });
  assert.equal(await middle(1), 'red');
  assert.equal(await middle(1.6), 'blue');
  assert.equal(await middle(2.6), 'red');
  assert.equal(await middle(3.6), 'blue');
  assert.equal(await middle(4.6), 'red');
  const report = await proof(project, 'landscape', { seconds: 0.5 });
  assert.equal(report.at, 1);
  assert.equal(report.frames, 15);
  for (const file of ['movie', 'slow', 'strip']) await access(report[file]);
  assert.deepEqual((await verify(project, 'landscape')).comparisons.map(c => c.equal), [true, true, true]);
});

test('an image canvas stays visible where another one covers part of it', { timeout: 120_000 }, async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'motion-fx-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const film = path.join(root, 'film');
  await initProject(film);
  const manifest = JSON.parse(await readFile(path.join(film, 'motion.json'), 'utf8'));
  await writeFile(path.join(film, 'motion.json'), JSON.stringify({ ...manifest, duration: 2, fps: 30, formats: { vertical: { width: 1080, height: 1920 } } }));
  for (const [name, background] of [['a', '#c02020'], ['b', '#2020c0']]) await sharp({ create: { width: 480, height: 270, channels: 3, background } }).png().toFile(path.join(film, `assets/${name}.png`));
  await writeFile(path.join(film, 'src/index.html'), `<!doctype html><html><head><meta charset="utf-8"><title>fx</title><style>html,body{margin:0;background:#000}#film{position:relative;width:100%;height:100%}img{position:absolute;width:1px;height:1px;opacity:0}canvas{position:absolute;left:0;top:0}</style></head><body><main id="film" data-composition-id="fx" data-width="__WIDTH__" data-height="__HEIGHT__" data-duration="__DURATION__" data-fps="__FPS__"><img id="a" src="assets/a.png" alt=""><img id="b" src="assets/b.png" alt=""><canvas id="under" width="1080" height="1920"></canvas><canvas id="over" width="1080" height="960"></canvas></main><script src="assets/vendor/gsap.min.js"></script><script src="assets/vendor/motion-fx.js"></script><script src="scene.js"></script></body></html>`);
  await writeFile(path.join(film, 'src/scene.js'), `const tl = gsap.timeline({ paused: true });
MotionFX.plates(tl, '#under', { fps: 30, duration: 2, plates: [{ image: '#a' }] });
MotionFX.plates(tl, '#over', { fps: 30, duration: 2, plates: [{ image: '#b' }] });
tl.fromTo('#over', { y: -964 }, { y: 0, duration: 0.8 }, 0.2);
window.__timelines = { fx: tl };`);
  await withBuild(await loadProject(film), 'vertical', async build => {
    for (const frame of await snapshot(build, path.join(root, 'shots'), [0.1, 1, 1.5])) {
      const { data } = await sharp(frame.path).ensureAlpha().extract({ left: 100, top: 1500, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
      assert.deepEqual([...data].map(v => v > 100), [true, false, false, true], `lower canvas missing in ${path.basename(frame.path)}`);
    }
  });
});
