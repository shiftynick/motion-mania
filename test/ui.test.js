import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { initProject, loadProject, provenanceWarnings } from '../src/project.js';
import { installUI } from '../src/effects.js';
import { plan } from '../src/storyboard.js';
import { run } from '../src/process.js';

test('the UI starter ships all components, timed cues and a complete asset manifest', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'mm-ui-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await assert.rejects(initProject(root, { template: 'wrong' }), /--template/);
  const cli = path.resolve('src/cli.js');
  const { stdout } = await run(process.execPath, [cli, 'init', root, '--template', 'ui', '--json'], { quiet: true });
  assert.ok(JSON.parse(stdout).ok);
  const project = await loadProject(root);
  const report = await plan(project);
  assert.equal(report.events.contact.frame, 90);
  assert.equal(report.cues.find(c => c.event === 'contact').at, 1.5);
  assert.deepEqual(await provenanceWarnings(project), []);
  const script = await readFile(path.join(root, 'src/scene.js'), 'utf8');
  for (const method of ['type', 'cursor', 'terminal', 'menu', 'chart']) assert.ok(script.includes(`MotionUI.${method}(`));
});

test('existing films can add the UI library once without losing local edits', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'mm-ui-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await initProject(root);
  const project = await loadProject(root);
  const { file, installed } = await installUI(project);
  assert.equal(installed, false);
  await rm(file);
  await writeFile(path.join(root, 'src/index.html'), '<script src="scene.js"></script>');
  const result = await installUI(project);
  assert.equal(result.installed, true);
  assert.match(result.next, /assets\/vendor\/motion-ui.js/);
  assert.equal(JSON.parse(await readFile(path.join(root, 'assets/manifest.json'))).assets.filter(a => a.path.endsWith('motion-ui.js')).length, 1);
  await writeFile(file, 'user edit');
  await assert.rejects(installUI(project), /differs/);
  assert.equal(await readFile(file, 'utf8'), 'user edit');
});
