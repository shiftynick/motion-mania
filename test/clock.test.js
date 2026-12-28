import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import vm from 'node:vm';
import { resolveCues, resolveEvents, resolveStarts } from '../src/clock.js';
import { initProject, loadProject, withBuild } from '../src/project.js';
import { plan } from '../src/storyboard.js';
import { peakIndex, soundReport } from '../src/sound.js';
import { parseTimes } from '../src/operations.js';

const manifest = { duration: 10, fps: 30 };
test('the event clock resolves forward references, fractional beats, seconds and signed frame offsets', () => {
  const clock = resolveEvents({ bpm: 137, beatOffset: 0.125, events: {
    reveal: { after: 'press', offsetFrames: 2 }, press: { beat: 4.5 }, title: 1.04,
    titleLead: { after: 'title', offsetFrames: -2 }, first: { frame: 0 }, last: { at: 9.96 },
  } }, manifest);
  assert.equal(clock.press.frame, Math.round((0.125 + 4.5 * 60 / 137) * 30));
  assert.equal(clock.reveal.frame, clock.press.frame + 2);
  assert.deepEqual(clock.title, { frame: 31, at: 31 / 30 });
  assert.equal(clock.titleLead.frame, 29);
  assert.equal(clock.last.frame, 299);
  assert.deepEqual(parseTimes('0, @titleLead, @press, 4.1', 10, clock), [0, 29 / 30, clock.press.at, 4.1]);
  assert.throws(() => parseTimes('@unknown', 10, clock), /Unknown storyboard event/);
  assert.equal(resolveStarts(`<section data-start='@first'><video data-start="@title">`, clock), `<section data-start='0'><video data-start="${31 / 30}">`);
  const cues = resolveCues({ cues: [{ at: 'press', effect: 'click' }, { at: 1.043, effect: 'tick' }] }, clock);
  assert.deepEqual(cues.cues[0], { at: clock.press.at, event: 'press', effect: 'click' });
  assert.equal(cues.cues[1].at, 1.043);
});

test('bad or ambiguous times fail before animation or synthesis', () => {
  for (const events of [null, [], { 'bad <tag>': 1 }, { a: { after: 'b' } }, { a: { after: 'b' }, b: { after: 'a' } },
    { a: 9.999 }, { a: -0.0001 }, { a: { beat: 1 } }, { a: { at: 1, frame: 0 } }, { a: { frame: 1.2 } },
    { a: { frame: 1, offsetFrames: 0.1 } }, { a: { at: 1, offset: 1 } }, { a: { after: 'constructor' } }]) {
    assert.throws(() => resolveEvents({ events }, manifest), /event/i);
  }
  assert.throws(() => resolveStarts('<audio data-start="@oops">', {}), /unknown storyboard event/);
  assert.throws(() => resolveCues({ cues: [{ at: 'toString' }] }, {}), /Cue 1/);
});

test('one storyboard change retimes the prepared clip, GSAP position and actual PCM peak together', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'motion-events-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await initProject(root);
  const project = await loadProject(root);
  const board = JSON.parse(await readFile(path.join(root, 'storyboard.json')));
  const file = path.join(root, 'src/index.html'), cuesFile = path.join(root, 'cues.json');
  const html = (await readFile(file, 'utf8')).replace('src="assets/score.wav"', 'src="__CUES__"').replace('data-start="3"', 'data-start="@press"');
  await writeFile(file, html);
  await writeFile(cuesFile, JSON.stringify({ cues: [{ at: 'press', effect: 'click' }] }));
  await assert.rejects(plan(project), /unknown storyboard event/);
  for (const frame of [60, 93]) {
    await writeFile(path.join(root, 'storyboard.json'), JSON.stringify({ ...board, events: { press: { frame } } }));
    const report = await plan(project);
    assert.equal(report.cues[0].at, frame / 60);
    const sound = await soundReport(project, cuesFile);
    assert.equal(sound.cues[0].event, 'press');
    await withBuild(project, 'landscape', async build => {
      const prepared = await readFile(path.join(build, 'index.html'), 'utf8');
      assert.ok(prepared.includes(`data-start="${frame / 60}"`));
      assert.ok(prepared.includes('src="mm-cues.wav"'));
      const context = { window: {} };
      vm.runInNewContext(prepared.match(/<script>([\s\S]*?)<\/script>/)[1], context);
      const clock = context.window.MotionClock;
      assert.equal(clock.at('press'), frame / 60);
      assert.equal(clock.at('press', -1), (frame - 1) / 60);
      assert.equal(clock.frame('press', 4), frame + 4);
      assert.throws(() => clock.at('missing'), /unknown event/);
      assert.throws(() => clock.at('press', -200), /outside/);
      const bytes = await readFile(path.join(build, 'mm-cues.wav'));
      assert.deepEqual(bytes, await readFile(sound.output));
      const samples = new Float32Array(bytes.buffer, bytes.byteOffset + 44, (bytes.length - 44) / 4);
      assert.equal(peakIndex(samples), frame * 800);
    });
  }
  assert.equal(await readFile(file, 'utf8'), html);
  await assert.rejects(readFile(path.join(root, 'src/mm-cues.wav')), /ENOENT/);
  await writeFile(cuesFile, JSON.stringify({ cues: [{ at: 'missing', effect: 'click' }] }));
  await assert.rejects(plan(project), /Cue 1/);
  await assert.rejects(withBuild(project, 'vertical', () => {}), /Cue 1/);
});
