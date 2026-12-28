import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { localDirectory, recordAssets } from './asset-records.js';

export const effectsSource = fileURLToPath(new URL('../templates/fx/motion-fx.js', import.meta.url));
export const effectsAsset = { path: 'vendor/motion-fx.js', origin: 'Motion Mania templates/fx/motion-fx.js; transitions adapted from Cinetic Studio', license: 'MIT (full notice in the file header)', usage: 'Image transitions, ink transfer and motion blur' };
export const uiSource = fileURLToPath(new URL('../templates/ui/motion-ui.js', import.meta.url));
export const uiAsset = { path: 'vendor/motion-ui.js', origin: 'Motion Mania templates/ui/motion-ui.js', license: 'MIT (full notice in the file header)', usage: 'Seekable UI animation components' };

export const installEffects = project => installLibrary(project, effectsAsset, effectsSource);
export const installUI = project => installLibrary(project, uiAsset, uiSource);

// Never overwrite a copy the film has edited.
async function installLibrary(project, asset, sourceFile) {
  await localDirectory(project.root, 'assets/vendor');
  const file = path.join(project.root, 'assets', asset.path), source = await readFile(sourceFile, 'utf8');
  let current;
  try { current = await readFile(file, 'utf8'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (current !== undefined && current !== source) throw new Error(`${file} differs from this version's library. Move it aside first; replacing it can change finished shots.`);
  if (current === undefined) {
    await writeFile(file, source, { flag: 'wx' });
  }
  await recordAssets(project, [asset]);
  const loaded = (await readFile(path.join(project.root, 'src/index.html'), 'utf8')).includes(`assets/${asset.path}`);
  return { ok: true, file, installed: current === undefined, ...(loaded ? {} : { next: `Load it in src/index.html after gsap.min.js and before scene.js: <script src="assets/${asset.path}"></script>` }) };
}
