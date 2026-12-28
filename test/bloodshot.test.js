import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { bloodshot, platePicks, renderArgs } from '../src/bloodshot.js';
import { loadProject, withBuild, writeJson } from '../src/project.js';
import { backendVersion, probe, run } from '../src/process.js';

const readJson = async file => JSON.parse(await readFile(file, 'utf8'));
const hash = async file => createHash('sha256').update(await readFile(file)).digest('hex');
const cli = path.resolve('src/cli.js');

async function fixture(t) {
  const base = await mkdtemp(path.join(tmpdir(), 'motion plate-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  const root = path.join(base, 'test film'), checkout = path.join(base, 'trusted checkout');
  await mkdir(path.join(root, 'src'), { recursive: true });
  await mkdir(path.join(root, 'assets'));
  await mkdir(path.join(checkout, 'scripts'), { recursive: true });
  const manifest = path.join(root, 'assets/manifest.json');
  await writeJson(manifest, { assets: [{ path: 'original', origin: 'Preserve me' }], credits: 'Keep these' });
  await writeJson(path.join(root, 'motion.json'), { name: 'Unit test', schemaVersion: 1, engine: `hyperframes@${backendVersion}`, fps: 24, duration: 2,
    formats: { wide: { width: 160, height: 90 }, tall: { width: 90, height: 160 } } });
  await writeJson(path.join(root, 'storyboard.json'), { events: { turn: { frame: 27 } } });
  const index = path.join(root, 'src/index.html');
  await writeFile(index, '<main data-duration="__DURATION__" data-width="__WIDTH__" data-height="__HEIGHT__" data-fps="__FPS__"><div data-track-index="2"></div></main>');
  const project = await loadProject(root);
  return { root, base, project, checkout, index, manifest, directory: path.join(root, 'assets/bloodshot') };
}

// Exercise the native process boundary without downloading or installing Bloodshot in CI.
async function fakeLauncher(checkout) {
  await writeFile(path.join(checkout, 'scripts/bloodshot'), `#!/usr/bin/env node
const { appendFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const args = process.argv.slice(2);
const [action, film, file] = args;
const opt = key => args[args.indexOf(key) + 1];
appendFileSync('calls.log', JSON.stringify(args) + '\\n');
if (action === 'verify') {
  if (film === 'invalid') console.log('invalid response');
  else console.log(JSON.stringify({ clean: film !== 'defect', frames: 6, first_defect: 'missing camera', warnings: ['check crop'] }));
} else if (action === 'scout') {
  if (film === 'unmarked') process.exit(1);
  const [width, height] = opt('--size').split('x').map(Number);
  console.log(JSON.stringify({from:2, to:8, width, height, fps:24,
    subjects:[{subject:'Rim', fastest:4, peak_step_px:8, tightest:7, min_margin_px:3}]}));
} else if (action === 'render') {
  if (film === 'fails' && opt('--size') === '90x160') process.exit(8);
  const size = film === 'wrong' ? '96x96' : opt('--size');
  execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'color=red:s=' + size + ':r=' + opt('--fps'),
    '-frames:v', film === 'short' ? '5' : '6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', file]);
} else process.exit(9);
`, { mode: 0o755 });
}
const posix = { skip: process.platform === 'win32' && 'Native rendering uses a POSIX checkout' };

test('Bloodshot ranges are half-open and parameter overrides stay separate', () => {
  const size = { width: 320, height: 180 };
  assert.deepEqual(renderArgs(size, 30, { fromFrame: 7, frames: 15, set: ['glaze=0.2', 'label=two words'] }),
    ['--size', '320x180', '--fps', '30', '--from', 'f7', '--to', 'f22', '--set', 'glaze=0.2', '--set', 'label=two words']);
  for (const options of [{ frames: 0 }, { frames: '1.2' }, { fromFrame: -1 }, { fromFrame: Number.MAX_SAFE_INTEGER, frames: 1 },
    { set: ['=x'] }, { set: ['bad'] }, { set: ['a=1\nb=2'] }]) assert.throws(() => renderArgs(size, 30, options));
});

test('the CLI verifies and renders each layout, keeps metadata and emits a reusable timed tag', posix, async t => {
  const { checkout, project, root, index, manifest, directory } = await fixture(t);
  await fakeLauncher(checkout);
  const original = await readFile(index, 'utf8');
  const result = JSON.parse((await run(process.execPath, [cli, 'bloodshot', 'render', 'cup', '--root', checkout,
    '--project', root, '--format', 'all', '--at', '@turn', '--set', 'glaze=0.18', '--set', 'label=two words & more',
    '--frames', '6', '--from-frame', '2', '--name', 'blue', '--scout', '--json'], { quiet: true })).stdout);
  assert.equal(result.ok, true);
  assert.equal(result.results.length, 2);
  assert.match(result.clip, /blue-__FORMAT__\.mp4.*data-start="@turn" data-duration="0\.25" data-track-index="3"/);
  const calls = (await readFile(path.join(checkout, 'calls.log'), 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(calls.map(c => c[0]), ['verify', 'scout', 'render', 'verify', 'scout', 'render']);
  assert.deepEqual(calls[0], ['verify', 'cup', '--size', '160x90', '--fps', '24', '--from', 'f2', '--to', 'f8',
    '--set', 'glaze=0.18', '--set', 'label=two words & more', '--json']);
  assert.deepEqual(calls[1].slice(1), calls[0].slice(1));
  assert.deepEqual(calls[2].slice(-3), ['--no-audio', '--backend', 'ffmpeg']);
  assert.equal(await readFile(index, 'utf8'), original);
  await writeFile(index, original.replace('</main>', result.clip + '</main>'));
  for (const { asset, output, warnings, format } of result.results) {
    assert.equal(asset.sha256, await hash(output));
    assert.equal(asset.bloodshot.verifiedFrames, 6);
    assert.deepEqual(warnings, ['check crop']);
    assert.deepEqual(asset.video, { ...project.manifest.formats[format], duration: 0.25, fps: 24, frames: 6 });
    await withBuild(project, format, async build => {
      const html = await readFile(path.join(build, 'index.html'), 'utf8');
      assert.ok(html.includes(`src="assets/bloodshot/blue-${format}.mp4"`));
      assert.match(html, /data-start="1\.125"/);
      const clip = { file: asset.path, start: 1.125, duration: 0.25, trim: 0 };
      const picks = await platePicks(build, [clip], 24, 48, []);
      assert.deepEqual(picks.map(p => [p.kind, p.frame, p.sourceFrame]), [['fastest', 29, 4], ['tightest', 32, 7]]);
      const trimmed = await platePicks(build, [{ ...clip, trim: 3 / 24 }], 24, 48, []);
      assert.deepEqual(trimmed.map(p => p.frame), [29]);
      await writeFile(path.join(build, 'assets', asset.path), 'changed');
      const warnings = [];
      assert.deepEqual(await platePicks(build, [clip], 24, 48, warnings), []);
      assert.match(warnings[0], /hash/);
    });
  }
  const saved = await readJson(manifest);
  assert.equal(saved.credits, 'Keep these');
  assert.equal(saved.assets[0].origin, 'Preserve me');
  assert.deepEqual(saved.assets.slice(1), result.results.map(r => r.asset));
  assert.deepEqual((await readdir(directory)).sort(), ['blue-tall.mp4', 'blue-wide.mp4']);
  await assert.rejects(bloodshot(project, 'render', 'cup', { root: checkout, name: 'blue' }), /provenance/);
});

test('bad verification and incomplete outputs never publish half a set or alter provenance', posix, async t => {
  const { checkout, project, manifest, directory } = await fixture(t);
  const saved = await readFile(manifest);
  await fakeLauncher(checkout);
  for (const [film, error] of [['defect', /missing camera/], ['invalid', /did not return JSON/], ['short', /5 frames/],
    ['wrong', /dimensions/], ['fails', /failed/]]) {
    await assert.rejects(bloodshot(project, 'render', film, { root: checkout, format: 'all' }), error);
    assert.deepEqual(await readdir(directory), []);
    assert.deepEqual(await readFile(manifest), saved);
  }
  await assert.rejects(bloodshot(project, 'render', 'cup', { root: checkout, frames: 7 }), /verified 6 frames/);
  await assert.rejects(bloodshot(project, 'render', 'unmarked', { root: checkout, scout: true }), /Stage.subject/);
  await assert.rejects(bloodshot(project, 'render', 'cup', { root: checkout, scout: true }), /verified shot/);
  await writeFile(path.join(directory, 'blue-tall.mp4'), 'mine');
  await assert.rejects(bloodshot(project, 'render', 'blue', { root: checkout, format: 'all' }), /overwrite/);
  assert.deepEqual(await readdir(directory), ['blue-tall.mp4']);
  assert.equal(await readFile(path.join(directory, 'blue-tall.mp4'), 'utf8'), 'mine');
});

test('import normalizes an existing clip to the project clock, drops sound and preserves the source', async t => {
  const { base, root, project } = await fixture(t);
  const source = path.join(base, 'source clip.mov');
  await run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=blue:s=120x90:r=12:d=0.5',
    '-f', 'lavfi', '-i', 'anullsrc=r=48000:d=0.5', '-c:v', 'libx264', '-c:a', 'aac', source], { quiet: true });
  const before = await hash(source);
  const result = JSON.parse((await run(process.execPath, [cli, 'bloodshot', 'import', source, '--project', root,
    '--name', 'blue', '--at', '1.75', '--json'], { quiet: true })).stdout);
  const { asset, output } = result.results[0];
  assert.equal(asset.bloodshot.sourceSha256, before);
  assert.equal(asset.bloodshot.input, 'source clip.mov');
  assert.equal(await hash(source), before);
  assert.equal((await probe(source)).streams.length, 2);
  assert.equal((await probe(output)).streams.length, 1);
  assert.deepEqual(asset.video, { width: 120, height: 90, fps: 24, frames: 12, duration: 0.5 });
  assert.match(result.clip, /src="assets\/bloodshot\/blue.mp4".*data-start="1.75" data-duration="0.25"/);
  await assert.rejects(bloodshot(project, 'import', source, { name: 'blue' }), /provenance/);
});

test('invalid inputs fail before rendering and media directories cannot redirect output', async t => {
  const { checkout, project, directory, base } = await fixture(t);
  await assert.rejects(bloodshot(project, 'render', 'cup', { root: '' }), /trusted Bloodshot checkout/);
  await assert.rejects(bloodshot(project, 'render', 'cup', { root: checkout }), /Missing executable/);
  await assert.rejects(bloodshot(project, 'render', '../cup', { root: checkout }), /short name/);
  await assert.rejects(bloodshot(project, 'import', 'cup.mp4', { name: '../cup' }), /--name/);
  await assert.rejects(bloodshot(project, 'import', 'cup.mp4', { at: '@constructor' }), /Unknown storyboard event/);
  await assert.rejects(bloodshot(project, 'import', 'cup.mp4', { at: '2' }), /--at/);
  const linked = path.join(base, 'linked');
  await mkdir(linked);
  await symlink(linked, directory, 'junction');
  await assert.rejects(bloodshot(project, 'import', 'cup.mp4'), /symlink/);
  assert.deepEqual(await readdir(linked), []);
});
