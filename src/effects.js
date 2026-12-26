import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { recordAssets } from './asset-records.js';

export const effectsSource = fileURLToPath(new URL('../templates/fx/motion-fx.js', import.meta.url));
export const effectsAsset = { path: 'vendor/motion-fx.js', origin: 'Motion Mania templates/fx/motion-fx.js; transitions adapted from Cinetic Studio', license: 'MIT (full notice in the file header)', usage: 'Image transitions, ink transfer and motion blur' };

// Add the effects library to an existing film. Never overwrite a copy the film has edited.
export async function installEffects(project) {
  const file = path.join(project.root, 'assets', effectsAsset.path), source = await readFile(effectsSource, 'utf8');
  let current;
  try { current = await readFile(file, 'utf8'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (current !== undefined && current !== source) throw new Error(`${file} differs from this version's library. Move it aside first; replacing it can change finished shots.`);
  if (current === undefined) {
    await mkdir(path.dirname(file), { recursive: true });
    await copyFile(effectsSource, file);
  }
  await recordAssets(project, [effectsAsset]);
  const loaded = (await readFile(path.join(project.root, 'src/index.html'), 'utf8')).includes('assets/vendor/motion-fx.js');
  return { ok: true, file, installed: current === undefined, ...(loaded ? {} : { next: 'Load it in src/index.html after gsap.min.js and before scene.js: <script src="assets/vendor/motion-fx.js"></script>' }) };
}
