import { mkdir, mkdtemp, readFile, readdir, rename } from 'node:fs/promises';
import path from 'node:path';
import { run } from './process.js';
import { writeJson } from './project.js';
import { readStoryboard } from './storyboard.js';

export function proofTimes({ duration, fps }, at, seconds) {
  if (!Number.isFinite(at) || at < 0 || at >= duration) throw new Error(`proof --at must be >= 0 and < ${duration}`);
  if (!Number.isFinite(seconds) || seconds < 0.5 || seconds > 4) throw new Error('proof --seconds must be from 0.5 to 4');
  const last = Math.round(duration * fps) - 1, count = Math.round(seconds * fps), middle = Math.round(at * fps);
  const first = Math.max(0, Math.min(middle - Math.floor(count / 2), last - count + 1));
  return Array.from({ length: Math.min(count, last + 1) }, (_, i) => Number(((first + i) / fps).toFixed(6)));
}

// The most recent proof of the cut at this time, in any format.
export async function findProof(project, at) {
  const parent = path.join(project.root, 'reviews');
  let latest = null, entries = [];
  try { entries = await readdir(parent, { withFileTypes: true }); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith('proof-')) continue;
    try {
      const report = JSON.parse(await readFile(path.join(parent, entry.name, 'report.json'), 'utf8'));
      if (Math.abs(report.at - at) < 1 / project.manifest.fps + 1e-6 && (!latest || report.createdAt > latest.createdAt)) latest = { format: report.format, createdAt: report.createdAt, movie: report.movie };
    } catch { /* incomplete proof */ }
  }
  return latest;
}

export async function proofWarnings(project, board) {
  const shot = board?.shots.find(s => s.hardest);
  return shot && !await findProof(project, shot.from) ? [`The hardest transition (into shot ${shot.index}, ${shot.name}, ${shot.from}s) has no moving proof. Run motion-mania proof and watch it before building the rest.`] : [];
}

export async function proof(project, format, { at, seconds = 1.5, withBuild, snapshot, sheet }) {
  const { fps } = project.manifest;
  if (at === undefined) {
    const shot = (await readStoryboard(project, { optional: true }))?.shots.find(s => s.hardest);
    if (!shot) throw new Error('proof needs --at <seconds>, or a storyboard shot marked "hardest": true');
    at = shot.from;
  }
  const times = proofTimes(project.manifest, at, seconds), parent = path.join(project.root, 'reviews');
  await mkdir(parent, { recursive: true });
  const output = await mkdtemp(path.join(parent, `proof-${format}-`));
  return withBuild(project, format, async build => {
    const frames = await snapshot(build, path.join(output, 'frames'), times);
    const pattern = path.join(output, 'frames', 'proof-%04d.png');
    for (const [i, frame] of frames.entries()) { const next = pattern.replace('%04d', String(i).padStart(4, '0')); await rename(frame.path, next); frame.path = next; }
    const encode = (rate, file) => run('ffmpeg', ['-v', 'error', '-y', '-framerate', String(rate), '-i', pattern, '-r', String(fps), '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', file], { quiet: true });
    const movie = path.join(output, 'proof.mp4'), slow = path.join(output, 'proof-slow.mp4');
    await encode(fps, movie); await encode(fps / 4, slow);
    // Consecutive frames from the cut onward, with a few before it.
    const cut = Math.max(0, times.findIndex(t => t >= at - 1e-6)), start = Math.max(0, Math.min(cut - 4, frames.length - 24));
    const strip = await sheet(frames.slice(start, start + 24), path.join(output, 'strip.png'), { width: 300, columns: 6 });
    const report = { ok: true, format, at, from: times[0], to: times.at(-1), fps, frames: frames.length, createdAt: new Date().toISOString(), movie, slow, strip, creativeReview: 'pending', note: 'Silent. proof.mp4 plays at film speed and proof-slow.mp4 at a quarter speed. Watch both when playback is available, and read the strip frame by frame. A written proof does not mean the transition works.' };
    await writeJson(path.join(output, 'report.json'), report);
    return report;
  });
}
