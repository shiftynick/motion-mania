import test from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import puppeteer from 'puppeteer-core';
import { initProject, loadProject, withBuild, writeJson } from '../../src/project.js';
import { hf, run } from '../../src/process.js';
import { scoutBuild } from '../../src/scout.js';
import { render } from '../../src/operations.js';
import { bloodshot } from '../../src/bloodshot.js';
import { plan } from '../../src/storyboard.js';

const cli = path.resolve('src/cli.js');
const options = { timeout: 120_000 };
async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'motion-scenes-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await initProject(root, { template: 'ui' });
  const { manifest } = await loadProject(root);
  await writeJson(path.join(root, 'motion.json'), { ...manifest, duration: 2, fps: 12, audioRequired: false, formats: { wide: { width: 320, height: 180 } } });
  await writeJson(path.join(root, 'storyboard.json'), { events: { contact: { frame: 6 } },
    shots: [{ from: 0, to: 2, action: 'Move', name: 'Test', reviewAt: 1.25 }] });
  const project = await loadProject(root);
  const scene = async (markup, js) => {
    await writeFile(path.join(root, 'src/index.html'), `<!doctype html><html><head><meta charset="utf-8"><title>Fixture</title>
      <style>html,body,main{margin:0;width:100%;height:100%;background:blue}main{position:relative;overflow:hidden} .box{position:absolute;top:20px;left:10px;width:20px;height:20px;background:white}</style>
      </head><body><main data-composition-id="test" data-width="__WIDTH__" data-height="__HEIGHT__" data-duration="__DURATION__" data-fps="__FPS__">${markup}</main>
      <script src="assets/vendor/gsap.min.js"></script><script src="assets/vendor/motion-ui.js"></script><script src="scene.js"></script></body></html>`);
    await writeFile(path.join(root, 'src/scene.js'), `const tl = gsap.timeline({paused:true});${js}
      window.__timelines = {test:tl};`);
  };
  const invoke = async (...args) => JSON.parse((await run(process.execPath, [cli, ...args, '--project', root, '--json'], { quiet: true })).stdout);
  return { project, scene, invoke };
}

test('scout ranks actual DOM bounds, skips hidden jumps, respects clip timing and adds picks to a review', options, async t => {
  const { project, scene, invoke } = await fixture(t);
  await scene(`<div id="box" class="box clip" data-scout="A &amp; B &lt;box&gt;" data-start="0" data-duration="1" data-track-index="0"></div>
    <div style="display:none"><div class="box" data-scout="Hidden"></div></div>
    <div id="other" class="box" style="top:3px"></div>`, `
    tl.set('#box', {x:285}, MotionClock.at('contact'));
    tl.set('#box', {x:300}, MotionClock.at('contact', 1));
    tl.set('#box', {x:0, opacity:0}, MotionClock.at('contact', 2));
    tl.set('#box', {opacity:1}, MotionClock.at('contact', 3));`);
  const [review] = (await invoke('review', '--scout', '--around', '@contact')).results;
  assert.deepEqual(review.transitionTimes, [0.5]);
  const scan = review.scout;
  assert.equal(scan.mode, 'marked');
  assert.equal(scan.framesScanned, 24);
  assert.equal(scan.subjects.length, 2);
  assert.equal(scan.subjects[0].visibleFrames, 11);
  assert.equal(scan.subjects[0].lastFrame, 11);
  assert.equal(scan.fastest.subject, 'A & B <box>');
  assert.equal(scan.fastest.frame, 6);
  assert.equal(scan.fastest.stepPx, 285);
  assert.equal(scan.tightest.marginPx, 5);
  assert.equal(scan.tightest.edge, 'right');
  assert.equal(scan.overflow.marginPx, -10);
  assert.equal(scan.overflow.frame, 7);
  assert.match(scan.warnings.join(' '), /Hidden never intersects/);
  assert.equal(scan.frames.length, 4);
  for (const frame of scan.frames) await access(frame.path);
  assert.ok((await sharp(scan.contact).metadata()).width > 960);
  assert.match(await readFile(review.critique, 'utf8'), /285 px\/frame/);
  const [picked] = (await invoke('scout', '--selector', '#other')).results;
  assert.equal(picked.mode, 'selector');
  assert.equal(picked.fastest, null);
  assert.equal(picked.tightest.marginPx, 3);
  assert.equal(picked.tightest.subject, '#other');
  await access(picked.report);
  await access(picked.contact);
  const frame = await invoke('frame', '--at', '@contact');
  assert.equal(frame.results[0].frames[0].time, 0.5);
  await withBuild(project, 'wide', async build => {
    await assert.rejects(scoutBuild(build, project.manifest, 'wide', { selector: '.missing' }), /matched no subjects/);
  });
});

test('all five UI helpers reconstruct from the requested time on a paused GSAP timeline', options, async t => {
  const { project, scene } = await fixture(t);
  await scene(`<div class="box" id="target"></div><div id="pointer"></div><div id="title"></div>
    <div id="menu"></div><div id="terminal"></div><div id="chart"></div>`, `
    MotionUI.type(tl, '#title', {text:'A🧑🏽‍💻B', duration:1, caret:true});
    MotionUI.menu(tl, '#menu', {items:['<b>safe</b>', 'Run'], selections:[{index:1, at:0.3, press:'contact'}, {index:0, at:1.1}]});
    MotionUI.cursor(tl, '#pointer', {size:10, from:[100,20], moves:[{to:'#target', at:'contact', duration:0.4, click:true}]});
    MotionUI.terminal(tl, '#terminal', {lines:[{text:'test', at:'contact', duration:0.5}, {text:'Pass', output:true, at:1.25}]});
    MotionUI.chart(tl, '#chart', {bars:[{label:'Pass', value:4},{label:'Fail',value:0}], max:8, at:'contact', duration:0.5});`);
  await withBuild(project, 'wide', async build => {
    const browser = await puppeteer.launch({ executablePath: (await hf(['browser', 'path'], { quiet: true })).stdout.trim(),
      headless: 'shell', defaultViewport: { width: 320, height: 180 }, args: ['--disable-gpu'] });
    try {
      const page = await browser.newPage();
      await page.goto(pathToFileURL(path.join(build, 'index.html')).href);
      const { states, reverse, errors } = await page.evaluate(() => {
        const tl = window.__timelines.test;
        const $ = selector => document.querySelector(selector);
        const sample = time => {
          tl.seek(time, true);
          const { x, y } = $('#pointer').getBoundingClientRect();
          return { x, y, scale: new DOMMatrix(getComputedStyle($('.mm-ui-arrow')).transform).a,
            ripple: Number($('.mm-ui-ripple').style.opacity), title: $('#title').textContent, caret: $('#title .mm-ui-caret').style.opacity,
            items: [...document.querySelectorAll('.mm-ui-item')].map(row => getComputedStyle(row).backgroundColor),
            injected: !!$('#menu b'), first: $('.mm-ui-run').textContent, output: getComputedStyle($('.mm-ui-line:last-child')).opacity,
            widths: [...document.querySelectorAll('.mm-ui-fill')].map(fill => fill.style.width), clip: $('.mm-ui-fill').style.clipPath };
        };
        const times = [0.05, 0.5, 0.75, 1, 1.5];
        const states = times.map(sample), reverse = times.toReversed().map(sample).reverse();
        const errors = [];
        for (const action of [
          () => MotionUI.cursor(tl, '#pointer', { from:[0,0], moves:[{to:[1,1], at:0.1, duration:0.2}] }),
          () => MotionUI.chart(tl, '#chart', { max:1, bars:[{label:'high', value:2}] }),
          () => MotionUI.menu(tl, '#menu', { items:['A'], selections:[{at:'contact',index:2}] }),
          () => MotionUI.type(tl, '#title', { at:'unknown' }),
        ]) { try { action(); } catch (err) { errors.push(err.message); } }
        return { states, reverse, errors };
      });
      assert.deepEqual(states, reverse);
      assert.equal(states[0].title, '');
      assert.equal(states[1].title, 'A');
      assert.equal(states[2].title, 'A🧑🏽‍💻');
      assert.equal(states[3].title, 'A🧑🏽‍💻B');
      assert.equal(states[3].caret, '0');
      assert.deepEqual([states[1].x, states[1].y], [20, 30]);
      assert.ok(Math.abs(states[1].scale - 0.86) < 0.001 && states[1].ripple > 0.99);
      assert.equal(states[1].injected, false);
      assert.notEqual(states[1].items[0], states[1].items[1]);
      assert.deepEqual(states[1].items, states[4].items.toReversed());
      assert.equal(states[2].first, 'te');
      assert.equal(states[2].output, '0');
      assert.equal(states[4].output, '1');
      assert.deepEqual(states[4].widths, ['50%', '0%']);
      assert.notEqual(states[1].clip, states[4].clip);
      assert.equal(errors.length, 4);
    } finally { await browser.close(); }
  });
});

test('a silent plate appears on the shared event and disappears exactly after its last rendered frame', options, async t => {
  const { project, scene } = await fixture(t);
  const file = path.join(project.root, 'test.mp4');
  await run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=red:s=320x180:r=12:d=0.5', '-c:v', 'libx264', file], { quiet: true });
  const { clip } = await bloodshot(project, 'import', file, { at: '@contact' });
  await scene(clip + '<div class="box" id="badge"></div>', "tl.to('#badge', {x:50, duration:1}, MotionClock.at('contact'));");
  const { output } = await render(project, 'wide', 'draft');
  const samples = path.join(project.root, 'samples.png');
  await run('ffmpeg', ['-v', 'error', '-i', output, '-vf',
    "select='eq(n,5)+eq(n,6)+eq(n,11)+eq(n,12)',crop=16:16:160:90,tile=4x1", '-frames:v', '1', samples], { quiet: true });
  const colors = await Promise.all([0, 1, 2, 3].map(async i => {
    const pixel = await sharp(samples).extract({ top: 0, left: i * 16, width: 1, height: 1 }).raw().toBuffer();
    return pixel[0] > 160 ? 'red' : pixel[2] > 160 ? 'blue' : 'unexpected';
  }));
  assert.deepEqual(colors, ['blue', 'red', 'red', 'blue']);
});

test('the portable Celadon demo maps native source projections to the same clock as the sound, without a compiler', options, async () => {
  const project = await loadProject(path.resolve('examples/ceramic'));
  const { events, cues } = await plan(project);
  await withBuild(project, 'vertical', async build => {
    const scan = await scoutBuild(build, project.manifest, 'vertical');
    assert.equal(scan.fastest.subject, 'Selection');
    assert.deepEqual(scan.warnings, []);
    assert.deepEqual(scan.plates.map(p => [p.subject, p.kind, p.sourceFrame, p.frame]),
      [['Rim', 'fastest', 23, 68], ['Rim', 'tightest', 46, 91]]);
    const [movement] = scan.plates;
    assert.equal(events.turn.frame + movement.sourceFrame, movement.frame);
    assert.equal(cues.find(cue => cue.event === 'rise').at, movement.frame / 30);
    assert.ok(scan.at.includes(movement.at));
  });
});
