import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { renderCues, validateCues, wavBuffer } from './sound-kit.js';

const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const eventName = /^[a-zA-Z][\w-]{0,63}$/;

// The storyboard owns the clock. Resolve each absolute time once, then use integer
// frames for references, so a chain of offsets cannot accumulate rounding drift.
export function resolveEvents(board, { fps, duration }) {
  const { events = {}, bpm, beatOffset = 0 } = board;
  if (!record(events) || Object.keys(events).length > 1000) throw new Error('storyboard.json events must be a map of up to 1000 names to times');
  const resolved = {}, resolving = new Set();
  function resolve(name) {
    if (!Object.hasOwn(events, name)) throw new Error(`Unknown storyboard event '${name}'`);
    if (Object.hasOwn(resolved, name)) return resolved[name];
    if (!eventName.test(name)) throw new Error(`Invalid event name '${name}': start with a letter and use up to 64 letters, digits, underscores or hyphens`);
    if (resolving.has(name)) throw new Error(`Circular storyboard event reference at '${name}'`);
    resolving.add(name);
    const value = events[name];
    const spec = typeof value === 'number' ? { at: value } : value;
    const keys = ['at', 'frame', 'beat', 'after'];
    if (!record(spec) || keys.filter(k => Object.hasOwn(spec, k)).length !== 1 ||
        Object.keys(spec).some(k => !keys.includes(k) && k !== 'offsetFrames') ||
        (spec.offsetFrames !== undefined && !Number.isSafeInteger(spec.offsetFrames))) {
      throw new Error(`Event '${name}' needs seconds or one of at, frame, beat, after and an optional integer offsetFrames`);
    }
    let frame;
    if (Object.hasOwn(spec, 'after')) {
      if (typeof spec.after !== 'string') throw new Error(`Event '${name}' needs an event name in after`);
      frame = resolve(spec.after).frame;
    } else if (Object.hasOwn(spec, 'beat')) {
      if (!Number.isFinite(spec.beat) || spec.beat < 0 || !Number.isFinite(bpm) || bpm <= 0 || bpm > 1000 || !Number.isFinite(beatOffset)) {
        throw new Error(`Event '${name}' needs a nonnegative beat, storyboard bpm (0..1000, exclusive of zero) and a finite beatOffset`);
      }
      frame = Math.round((beatOffset + spec.beat * 60 / bpm) * fps);
    } else if (Object.hasOwn(spec, 'at')) {
      if (!Number.isFinite(spec.at) || spec.at < 0) throw new Error(`Event '${name}' needs nonnegative seconds`);
      frame = Math.round(spec.at * fps);
    } else {
      if (!Number.isSafeInteger(spec.frame) || spec.frame < 0) throw new Error(`Event '${name}' needs a nonnegative integer frame`);
      frame = spec.frame;
    }
    frame += spec.offsetFrames ?? 0;
    if (!Number.isSafeInteger(frame) || frame < 0 || frame >= Math.max(1, Math.round(duration * fps))) throw new Error(`Event '${name}' falls outside the film after frame rounding`);
    resolving.delete(name);
    return resolved[name] = { frame, at: frame / fps };
  }
  for (const name of Object.keys(events)) resolve(name);
  return resolved;
}

export async function projectEvents(project) {
  let source;
  try { source = await readFile(path.join(project.root, 'storyboard.json'), 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return {}; throw error; }
  return resolveEvents(JSON.parse(source), project.manifest);
}

export function timestamp(value, events = {}) {
  const token = String(value).trim();
  if (!token.startsWith('@')) return token ? Number(token) : NaN;
  const name = token.slice(1);
  if (!Object.hasOwn(events, name)) throw new Error(`Unknown storyboard event '${name}'`);
  return events[name].at;
}

export function resolveCues(sheet, events) {
  if (!Array.isArray(sheet?.cues)) throw new Error('Cue sheet requires a cues array');
  return { ...sheet, cues: sheet.cues.map((cue, i) => {
    if (typeof cue?.at !== 'string') return cue;
    if (!Object.hasOwn(events, cue.at)) throw new Error(`Cue ${i + 1}: unknown storyboard event '${cue.at}'`);
    return { ...cue, event: cue.at, at: events[cue.at].at };
  }) };
}

// Serialized into the prepared composition. Only validated names and numbers
// enter the script. The named times are available before any author script runs.
function installClock(events, fps, duration) {
  function frame(name, offsetFrames = 0) {
    if (!Object.hasOwn(events, name)) throw new Error(`MotionClock: unknown event '${name}'`);
    if (!Number.isSafeInteger(offsetFrames)) throw new Error('MotionClock: offsetFrames must be an integer');
    const f = events[name].frame + offsetFrames;
    if (f < 0 || f >= Math.max(1, Math.round(duration * fps))) throw new Error(`MotionClock: '${name}' plus offset falls outside the film`);
    return f;
  }
  window.MotionClock = Object.freeze({ fps, duration, frame, at: (name, offsetFrames) => frame(name, offsetFrames) / fps });
}

export function resolveStarts(html, events) {
  return html.replace(/(\bdata-start\s*=\s*)(["'])@([^"']*)\2/g, (_, attr, quote, name) => {
    if (!Object.hasOwn(events, name)) throw new Error(`data-start: unknown storyboard event '${name}'`);
    return `${attr}${quote}${events[name].at}${quote}`;
  });
}

export async function cueSheet(project, events) {
  let sheet;
  try { sheet = JSON.parse(await readFile(path.join(project.root, 'cues.json'), 'utf8')); }
  catch (error) { throw new Error(`__CUES__ requires a project cues.json: ${error.message}`); }
  const resolved = resolveCues(sheet, events);
  validateCues(resolved, project.manifest);
  return resolved;
}

export async function prepareClock(project, html, destination) {
  const events = await projectEvents(project);
  const { fps, duration } = project.manifest;
  html = resolveStarts(html, events);
  if (Object.keys(events).length) {
    const tag = `<script>(${installClock})(${JSON.stringify(events)},${fps},${duration});</script>`;
    const at = html.match(/<script\b|<\/head>|<body\b/i)?.index ?? 0;
    html = html.slice(0, at) + tag + '\n' + html.slice(at);
  }
  if (html.includes('__CUES__')) {
    const { samples, rate } = renderCues(await cueSheet(project, events), { duration, fps });
    // Regenerate only in the isolated build. Never replace an authored stem.
    await writeFile(path.join(destination, 'mm-cues.wav'), wavBuffer(samples, rate), { flag: 'wx' });
    html = html.replaceAll('__CUES__', 'mm-cues.wav');
  }
  return html;
}
