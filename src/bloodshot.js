import { constants, createReadStream } from 'node:fs';
import { access, link, lstat, mkdtemp, readFile, realpath, rm, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { localDirectory, recordAssets } from './asset-records.js';
import { projectEvents, timestamp } from './clock.js';
import { selectFormats } from './project.js';
import { run } from './process.js';

async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

const integer = (value, min, flag) => {
  if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(Number(value)) || Number(value) < min) throw new Error(`${flag} must be an integer >= ${min}`);
  return Number(value);
};

export function renderArgs({ width, height }, fps, { set = [], fromFrame = 0, frames } = {}) {
  const first = integer(fromFrame, 0, '--from-frame');
  const args = ['--size', `${width}x${height}`, '--fps', String(fps)];
  if (first) args.push('--from', `f${first}`);
  if (frames !== undefined) {
    const end = first + integer(frames, 1, '--frames');
    if (!Number.isSafeInteger(end)) throw new Error('Bloodshot frame range is too large');
    args.push('--to', `f${end}`);
  }
  for (const param of set) {
    if (!/^[A-Za-z_][\w-]{0,63}=[^\0\r\n]{1,256}$/.test(param)) throw new Error('Use --set NAME=VALUE for each Bloodshot parameter');
    args.push('--set', param);
  }
  return args;
}

// Use only an explicitly selected, trusted source checkout. The standalone
// Bloodshot viewer is not a compiler. No native code runs on a normal build.
async function checkout(value) {
  if (!value) throw new Error('bloodshot render needs --root <trusted Bloodshot checkout> or BLOODSHOT_ROOT. Run scripts/bloodshot setup there first, or import a rendered clip.');
  const root = await realpath(path.resolve(value));
  const launcher = path.join(root, 'scripts/bloodshot');
  try { await access(launcher, constants.X_OK); }
  catch { throw new Error(`Missing executable ${launcher}. Use the source checkout, not the standalone viewer.`); }
  const git = await run('git', ['-C', root, 'rev-parse', '--show-toplevel', 'HEAD'], { quiet: true, allowFailure: true }).catch(() => null);
  const [top, revision] = git?.code === 0 ? git.stdout.trim().split(/\r?\n/) : [];
  return { root, launcher, revision: top === root ? revision : null };
}

async function renderShot(repo, film, file, dimensions, fps, options) {
  const args = renderArgs(dimensions, fps, options);
  const execute = (argv, extra) => run(repo.launcher, argv, { cwd: repo.root, ...extra });
  const check = await execute(['verify', film, ...args, '--json'], { quiet: true, allowFailure: true });
  let verification;
  try { verification = JSON.parse(check.stdout); }
  catch { throw new Error(`Bloodshot verification did not return JSON. Check setup in the checkout. ${(check.stderr || check.stdout).slice(-1000)}`); }
  if (check.code !== 0 || verification?.clean !== true || !Number.isSafeInteger(verification.frames) || verification.frames < 1) {
    throw new Error(`Bloodshot verification failed for ${film}: ${JSON.stringify(verification?.first_defect ?? verification?.findings ?? verification).slice(0, 1000)}`);
  }
  if (options.frames !== undefined && verification.frames !== Number(options.frames)) throw new Error(`Bloodshot verified ${verification.frames} frames, expected ${options.frames}`);
  let scout;
  if (options.scout) {
    const result = await execute(['scout', film, ...args, '--json'], { quiet: true, allowFailure: true });
    if (result.code !== 0) throw new Error(`Bloodshot scout needs Stage.subject marks. Try without --scout. ${(result.stderr || result.stdout).slice(-500)}`);
    try { scout = JSON.parse(result.stdout); }
    catch { throw new Error('Bloodshot scout did not return JSON'); }
    if (!Array.isArray(scout?.subjects) || !scout.subjects.length || scout.width !== dimensions.width || scout.height !== dimensions.height ||
        scout.fps !== fps || scout.from !== Number(options.fromFrame ?? 0) || scout.to - scout.from !== verification.frames) {
      throw new Error('Bloodshot scout returned no subjects or did not match the verified shot');
    }
  }
  await execute(['render', film, file, ...args, '--no-audio', '--backend', 'ffmpeg'], { timeout: 86_400_000 });
  return {
    origin: `Bloodshot render of ${film}`,
    bloodshot: { film, revision: repo.revision, args, verifiedFrames: verification.frames, ...(scout ? { scout } : {}),
      ...(/^\d+$/.test(process.env.BLOODSHOT_SPP) ? { samplesPerPixel: process.env.BLOODSHOT_SPP } : {}) },
    warnings: verification.warnings ?? [],
  };
}

// Source projections have their own coordinate system. Keep those metrics
// separate from DOM geometry, but inspect the corresponding composed frames.
export async function platePicks(build, videos, fps, frames, warnings) {
  if (!videos.length) return [];
  let manifest;
  try { manifest = JSON.parse(await readFile(path.join(build, 'assets/manifest.json'), 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  const motion = [], margins = [], hashes = new Map();
  for (const video of videos) {
    if (!/^bloodshot\/[\w-]+\.mp4$/.test(video.file)) continue;
    const asset = manifest.assets?.find(a => a.path === video.file);
    const scout = asset?.bloodshot?.scout;
    if (!Array.isArray(scout?.subjects)) continue;
    if (!hashes.has(video.file)) hashes.set(video.file, await digest(path.join(build, 'assets', video.file)).catch(() => null));
    if (!asset.sha256 || hashes.get(video.file) !== asset.sha256 || scout.fps !== fps || video.retimed) {
      warnings.push(`Skipped source projections for ${video.file}. Check the plate hash, fps and playback timing.`);
      continue;
    }
    const pick = (s, kind, value) => {
      const sourceFrame = s[kind];
      if (!Number.isSafeInteger(sourceFrame) || sourceFrame < scout.from || sourceFrame >= scout.to || !Number.isFinite(value)) return;
      const local = (sourceFrame - scout.from) / fps - video.trim;
      const frame = Math.round((video.start + local) * fps);
      if (!(local >= 0 && local < video.duration && frame >= 0 && frame < frames)) return;
      const info = { source: 'bloodshot', file: video.file, sourceFrame, subject: String(s.subject), kind, frame, at: Number((frame / fps).toFixed(6)) };
      if (kind === 'fastest') motion.push({ ...info, stepPx: value });
      else margins.push({ ...info, kind: value < 0 ? 'overflow' : kind, marginPx: value });
    };
    for (const s of scout.subjects) {
      if (s?.peak_step_px > 0) pick(s, 'fastest', s.peak_step_px);
      if (s) pick(s, 'tightest', s.min_margin_px);
    }
  }
  return [...motion.sort((a, b) => b.stepPx - a.stepPx).slice(0, 1), ...margins.sort((a, b) => a.marginPx - b.marginPx).slice(0, 1)];
}

async function importShot(input, output, fps) {
  const file = await realpath(path.resolve(input));
  if (!(await stat(file)).isFile() || !/\.(mp4|mov|mkv|webm)$/i.test(file)) throw new Error('bloodshot import needs a local MP4, MOV, MKV or WebM video');
  // Normalize frame rate and pixel format for the browser. Never alter the original.
  await run('ffmpeg', ['-v', 'error', '-nostdin', '-xerror', '-protocol_whitelist', 'file', '-i', file, '-map', '0:V:0', '-an',
    '-map_metadata', '-1', '-vf', `fps=${fps},pad=ceil(iw/2)*2:ceil(ih/2)*2`, '-c:v', 'libx264', '-crf', '15',
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', output], { quiet: true });
  return { origin: `Imported Bloodshot plate from ${path.basename(file)}`, bloodshot: { input: path.basename(file), sourceSha256: await digest(file) }, warnings: [] };
}

// Count decoded frames as well as reading the container. A successful child
// process is insufficient evidence that the complete shot was written.
async function inspectShot(file, fps, dimensions, expectedFrames) {
  const { stdout, stderr } = await run('ffprobe', ['-v', 'error', '-protocol_whitelist', 'file', '-count_frames', '-show_streams', '-of', 'json', file], { quiet: true });
  if (stderr.trim()) throw new Error(`Could not decode the entire Bloodshot plate: ${stderr.slice(-500)}`);
  const { streams } = JSON.parse(stdout), video = streams.find(s => s.codec_type === 'video');
  const [num, den] = String(video?.avg_frame_rate).split('/').map(Number);
  const frames = Number(video?.nb_read_frames);
  if (streams.length !== 1 || video?.codec_name !== 'h264' || video.pix_fmt !== 'yuv420p' ||
      !(video.width > 0 && video.height > 0) || !Number.isSafeInteger(frames) || frames < 1 ||
      !Number.isFinite(num / den) || Math.abs(num / den - fps) > 0.001) {
    throw new Error(`Expected one silent, decodable H.264 yuv420p video at ${fps} fps`);
  }
  if (dimensions && (video.width !== dimensions.width || video.height !== dimensions.height)) throw new Error('Bloodshot output dimensions do not match the requested layout');
  if (expectedFrames && frames !== expectedFrames) throw new Error(`Bloodshot returned ${frames} frames, expected ${expectedFrames}`);
  return { width: video.width, height: video.height, fps, frames, duration: frames / fps };
}

export async function bloodshot(project, action, input, options = {}) {
  const render = action === 'render';
  if (!['render', 'import'].includes(action) || !input) throw new Error('Use bloodshot render <film> or bloodshot import <video>');
  if (render && !/^[a-zA-Z][\w-]*$/.test(input)) throw new Error('Use a Bloodshot film short name, e.g. celadon');
  const name = options.name ?? (render ? input : path.parse(input).name);
  if (!/^[a-zA-Z0-9][\w-]{0,95}$/.test(name)) throw new Error('Use --name with 1–96 letters, numbers, hyphens or underscores and no directories');
  const { fps, formats, duration } = project.manifest;
  const selected = render ? selectFormats(project, options.format) : [null];
  const at = String(options.at ?? '0').trim(), event = at.startsWith('@');
  const start = timestamp(at, event ? await projectEvents(project) : {});
  if (!Number.isFinite(start) || start < 0 || start >= duration) throw new Error('Use --at with seconds inside the film or @event from the storyboard');
  const repo = render ? await checkout(options.root ?? process.env.BLOODSHOT_ROOT) : null;
  const directory = await localDirectory(project.root, 'assets/bloodshot');
  const manifest = path.join(project.root, 'assets/manifest.json');
  if (!(await lstat(manifest)).isFile()) throw new Error('assets/manifest.json must be a regular file');
  const { assets } = JSON.parse(await readFile(manifest, 'utf8'));
  if (!Array.isArray(assets)) throw new Error('assets/manifest.json must contain an assets array');
  const targets = selected.map(format => {
    const file = `${name}${format ? '-' + format : ''}.mp4`;
    return { format, file, output: path.join(directory, file), relative: `bloodshot/${file}` };
  });
  for (const { relative, output } of targets) {
    if (assets.some(a => a.path === relative)) throw new Error(`Refusing to replace assets/${relative} provenance. Choose a new --name.`);
    try { await lstat(output); throw new Error(`Refusing to overwrite ${output}. Choose a new --name.`); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  const stage = await mkdtemp(path.join(directory, '.pending-'));
  const published = [], results = [];
  try {
    for (const { format, file, relative, output } of targets) {
      const temp = path.join(stage, file);
      const { origin, bloodshot: source, warnings } = render
        ? await renderShot(repo, input, temp, formats[format], fps, options)
        : await importShot(input, temp, fps);
      const video = await inspectShot(temp, fps, render ? formats[format] : null, source.verifiedFrames);
      const asset = { path: relative, origin, usage: 'Silent video plate', sha256: await digest(temp), video, bloodshot: source };
      results.push({ format, output, asset, warnings });
    }
    const html = await readFile(path.join(project.root, 'src/index.html'), 'utf8');
    const track = Math.max(-1, ...Array.from(html.matchAll(/data-track-index\s*=\s*["']?(\d+)/g), m => Number(m[1]))) + 1;
    const src = targets.length === 1 ? `assets/${targets[0].relative}` : `assets/bloodshot/${name}-__FORMAT__.mp4`;
    const length = Math.min(duration - start, ...results.map(r => r.asset.video.duration));
    const clip = `<video id="plate-${name}" class="clip" src="${src}" muted playsinline preload="auto" data-start="${event ? at : start}" data-duration="${length}" data-track-index="${track}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover"></video>`;
    // Publish the set only after every layout passes. Hard links exclude
    // overwrites even if two workers race to publish the same name.
    for (const { file, output } of targets) {
      await link(path.join(stage, file), output);
      published.push(output);
    }
    await recordAssets(project, results.map(r => r.asset));
    return { ok: true, command: `bloodshot ${action}`, project: project.root, results, clip,
      note: 'Insert the video tag inside the composition root before foreground layers. Check its crop, timing and rights. The plate is silent. Keep the Blood source separately for future edits.' };
  } catch (error) {
    for (const file of published) await rm(file, { force: true });
    throw error;
  } finally { await rm(stage, { recursive: true, force: true }); }
}
