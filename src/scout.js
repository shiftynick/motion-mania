import { hf } from './process.js';
import { platePicks } from './bloodshot.js';

// This function runs in Chrome, on the prepared film, with no Node bindings.
// Keep only extrema per subject, not a frames × elements table.
export async function scoutDocument({ width, height, fps, frames, selector }) {
  await document.fonts.ready;
  const root = document.querySelector('[data-composition-id]');
  const timeline = window.__timelines?.[root?.dataset.compositionId];
  if (!root || typeof timeline?.seek !== 'function') throw new Error('Scout needs a registered, seekable composition timeline');
  const warnings = [];
  let nodes, mode;
  if (selector !== undefined) {
    mode = 'selector';
    try { nodes = [...root.querySelectorAll(selector)]; }
    catch { throw new Error(`Invalid scout selector: ${selector}`); }
    if (!nodes.length) throw new Error(`Scout selector matched no subjects: ${selector}`);
  } else {
    nodes = [...root.querySelectorAll('[data-scout]')];
    mode = nodes.length ? 'marked' : 'automatic';
    if (!nodes.length) {
      nodes = [...root.querySelectorAll('*')].filter(el =>
        !el.closest('script,style,link,audio,source,template,[data-scout-ignore]') &&
        (el.matches('img,video,canvas,svg') || (!el.children.length && !el.closest('svg') && !el.matches('br,hr'))));
    }
  }
  const limit = 128;
  if (nodes.length > limit) {
    if (mode !== 'automatic') throw new Error(`Scout matched ${nodes.length} subjects, narrow the selector to at most ${limit}`);
    warnings.push(`Scanned the first ${limit} of ${nodes.length} automatic candidates. Use data-scout or --selector to narrow the scan.`);
    nodes.length = limit;
  }
  const precise = value => Math.round(value * 1000) / 1000;
  const t = frame => Number((frame / fps).toFixed(6));
  const subjects = nodes.map((el, index) => {
    const name = el.dataset.scout?.trim() || (el.id ? '#' + el.id : el.localName + '.' + [...el.classList].join('.') + '[' + (index + 1) + ']');
    const ancestors = [];
    for (let parent = el; parent; parent = parent.parentElement) {
      ancestors.push(parent);
      if (parent === root) break;
    }
    return { el, ancestors, previous: null, result: { name, index, visibleFrames: 0, firstFrame: null, lastFrame: null, fastest: null, tightest: null, overflow: null } };
  });

  for (let frame = 0; frame < frames; frame++) {
    const now = frame / fps;
    timeline.seek(now, true);
    await Promise.resolve(); // Flush deferred work from timeline setters.
    const visible = new Map();
    const active = el => {
      if (visible.has(el)) return visible.get(el);
      const style = getComputedStyle(el);
      const start = Number(el.dataset.start ?? 0), duration = Number(el.dataset.duration ?? Infinity);
      const inTime = now + 1e-7 >= start && now + 1e-7 < start + duration;
      const show = inTime && style.display !== 'none' && style.visibility === 'visible' && Number(style.opacity) > 0.01;
      visible.set(el, show);
      return show;
    };
    for (const subject of subjects) {
      const { el, ancestors, result, previous } = subject;
      subject.previous = null;
      if (!el.isConnected || !ancestors.every(active)) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0 || r.right <= 0 || r.left >= width || r.bottom <= 0 || r.top >= height) continue;
      if (mode === 'automatic' && r.width >= width - 1 && r.height >= height - 1) continue;
      const point = () => ({ frame, at: t(frame), box: { x: precise(r.x), y: precise(r.y), width: precise(r.width), height: precise(r.height) } });
      result.firstFrame ??= frame;
      result.lastFrame = frame;
      result.visibleFrames++;
      const margins = [r.left, r.top, width - r.right, height - r.bottom];
      const marginPx = precise(Math.min(...margins));
      const key = marginPx < 0 ? 'overflow' : 'tightest';
      if (!result[key] || marginPx < result[key].marginPx) {
        result[key] = { ...point(), marginPx, edge: ['left', 'top', 'right', 'bottom'][margins.indexOf(Math.min(...margins))] };
      }
      // Maximum corner displacement also catches centered zooms. Never bridge
      // hidden frames, exits or cuts between different elements.
      if (previous) {
        const dx = Math.max(Math.abs(previous.left - r.left), Math.abs(previous.right - r.right));
        const dy = Math.max(Math.abs(previous.top - r.top), Math.abs(previous.bottom - r.bottom));
        const stepPx = precise(Math.hypot(dx, dy));
        if (stepPx > (result.fastest?.stepPx ?? 0)) result.fastest = { ...point(), stepPx };
      }
      subject.previous = r;
    }
  }
  const results = subjects.map(s => s.result);
  if (mode !== 'automatic') for (const s of results) if (!s.visibleFrames) warnings.push(`${s.name} never intersects the frame while visible.`);
  const videos = [...root.querySelectorAll('video[src]')].filter(el =>
    (selector === undefined ? !el.closest('[data-scout-ignore]') : el.matches(selector)) &&
    /^(?:\.\/)?assets\/bloodshot\//.test(el.getAttribute('src'))).map(el => ({
      file: el.getAttribute('src').replace(/^(?:\.\/)?assets\//, ''), start: Number(el.dataset.start ?? 0),
      duration: Number(el.dataset.duration ?? frames / fps), trim: Number(el.dataset.mediaStart ?? 0),
      retimed: Number(el.dataset.playbackRate ?? 1) !== 1 || el.hasAttribute('data-automation') || el.loop,
    }));
  return { mode, subjects: results, warnings, videos };
}

export function scoutPicks(subjects, frames, fps, plates = []) {
  const ranked = kind => subjects.filter(s => s[kind]).map(s => ({ subject: s.name, index: s.index, kind, ...s[kind] }))
    .sort((a, b) => (kind === 'fastest' ? b.stepPx - a.stepPx : a.marginPx - b.marginPx) || a.frame - b.frame || a.index - b.index);
  const fastest = ranked('fastest'), tightest = ranked('tightest'), overflow = ranked('overflow');
  const picks = [...fastest.slice(0, 2), ...tightest.slice(0, 2), ...overflow.slice(0, 1), ...plates];
  const selected = new Set();
  for (const pick of picks) for (const n of [pick.frame - 1, pick.frame, pick.frame + 1]) if (n >= 0 && n < frames) selected.add(n);
  const at = [...selected].sort((a, b) => a - b).map(f => Number((f / fps).toFixed(6)));
  return { fastest: fastest[0] ?? null, tightest: tightest[0] ?? null, overflow: overflow[0] ?? null, picks, at };
}

// A repeated timestamp may deserve several distinct annotations. Keep the
// underlying PNGs clean and use one three-frame row per finding on the sheet.
export function scoutRows(scan, frames) {
  const byFrame = new Map(frames.map(f => [Math.round(f.time * scan.fps), f]));
  return scan.picks.flatMap(pick => [-1, 0, 1].map(offset => {
    const index = pick.frame + offset;
    if (index < 0 || index >= scan.framesScanned) return null;
    const frame = byFrame.get(index);
    if (!frame) throw new Error(`Missing scout evidence for frame ${index}`);
    return { ...frame, index, ...(offset === 0 ? { pick } : {}) };
  }));
}

// WebGL cannot sample textures across file:// origins. Give the build a single
// virtual origin inside Chrome. No listening socket or access to other folders.
async function openComposition(page, build) {
  const { Hono } = await import('hono');
  const { serveStatic } = await import('@hono/node-server/serve-static');
  const local = new Hono().use(serveStatic({ root: build }));
  const origin = 'https://motion-mania.invalid';
  const warnings = new Set();
  await page.setRequestInterception(true);
  async function respond(request) {
    const url = new URL(request.url());
    if (['data:', 'blob:'].includes(url.protocol)) return request.continue();
    if (url.origin !== origin || !['GET', 'HEAD'].includes(request.method())) {
      warnings.add('Scout only loads local project assets. Check for external resources or dynamic requests.');
      return request.abort();
    }
    const headers = new Headers();
    const range = request.headers().range;
    // Intercepted responses are buffered. Bound open-ended media reads to 1 MiB.
    if (range) headers.set('range', range.replace(/^bytes=(\d+)-$/, (_, start) => `bytes=${start}-${Number(start) + 1048575}`));
    const response = await local.request(url.href, { method: request.method(), headers });
    if (response.status >= 400 && url.pathname !== '/favicon.ico') warnings.add(`Scout could not load ${url.pathname} (HTTP ${response.status}).`);
    return request.respond({ status: response.status, headers: Object.fromEntries(response.headers), body: new Uint8Array(await response.arrayBuffer()) });
  }
  page.on('request', request => {
    respond(request).catch(error => {
      if (request.isInterceptResolutionHandled() || page.isClosed()) return;
      warnings.add(`Scout asset request failed: ${error.message}`);
      request.abort().catch(() => {});
    });
  });
  await page.goto(`${origin}/index.html`, { waitUntil: 'load' });
  return warnings;
}

export async function scoutBuild(build, manifest, format, { selector } = {}) {
  const { fps, duration } = manifest, { width, height } = manifest.formats[format];
  const frames = Math.max(1, Math.round(fps * duration));
  const { default: puppeteer } = await import('puppeteer-core');
  const executablePath = (await hf(['browser', 'path'], { quiet: true })).stdout.trim();
  const browser = await puppeteer.launch({
    executablePath, headless: 'shell', defaultViewport: { width, height, deviceScaleFactor: 1 },
    // Full Chrome needs an explicit software backend for WebGL transitions.
    args: ['--use-gl=angle', '--use-angle=swiftshader'], protocolTimeout: 600_000,
  });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const loadWarnings = await openComposition(page, build);
    if (errors.length) throw new Error(`Scout failed to load the composition: ${errors[0]}`);
    await page.waitForFunction(() => !!window.__timelines?.[document.querySelector('[data-composition-id]')?.dataset.compositionId], { timeout: 10_000 })
      .catch(() => { throw new Error(errors[0] ?? 'Scout needs a registered timeline matching data-composition-id'); });
    const { videos, ...scan } = await page.evaluate(scoutDocument, { width, height, fps, frames, selector });
    if (errors.length) throw new Error(`Scout failed during a seek: ${errors[0]}`);
    scan.warnings.push(...loadWarnings);
    const plates = await platePicks(build, videos, fps, frames, scan.warnings);
    if (!plates.length && !scan.subjects.some(s => s.visibleFrames)) throw new Error('No visible scout subjects. Mark a visible element with data-scout or use --selector, including for full-frame artwork.');
    return { format, width, height, fps, framesScanned: frames, ...scan, ...scoutPicks(scan.subjects, frames, fps, plates), plates,
      scope: 'One GSAP seek per output frame. Fastest measures bounding-box corner travel between consecutive visible frames. Tightest measures in-frame clearance, overflow is signed. DOM bounds exclude occlusion, masks and the contents of canvases and videos. Confirm in the rendered frames.' +
        (plates.length ? ' Bloodshot picks use projected centers and margins in source pixels before any CSS crop.' : '') };
  } finally { await browser.close(); }
}
