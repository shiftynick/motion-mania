/*! Motion Mania UI. Copyright (c) 2026 Motion Mania contributors.
 * MIT License. Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal in the
 * Software without restriction, including without limitation the rights to use, copy,
 * modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and
 * to permit persons to whom the Software is furnished to do so, subject to the following
 * conditions: The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT
 * WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
 * MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL
 * THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
 * WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
 * WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
(function (global) {
  'use strict';
  const fail = message => { throw new Error(`MotionUI: ${message}`); };
  const element = target => (typeof target === 'string' ? document.querySelector(target) : target) || fail(`no element matches ${target}`);
  const positive = (x, name) => Number.isFinite(x) && x > 0 ? x : fail(`${name} must be positive`);
  const time = at => typeof at === 'string'
    ? (global.MotionClock ?? fail('named positions need storyboard events')).at(at)
    : Number.isFinite(at) && at >= 0 ? at : fail('at must be nonnegative seconds or an event name');
  const list = (items, name) => Array.isArray(items) && items.length ? items : fail(`${name} must be a nonempty array`);
  const clamp = u => Math.max(0, Math.min(1, u));
  const accent = 'var(--mm-ui-accent, #62e4bb)';
  const dim = 'var(--mm-ui-dim, #a7adbb)';
  const panel = 'background:var(--mm-ui-panel,#191e28);color:var(--mm-ui-ink,#f6f7f9);border-radius:.65em;padding:.6em;';
  function add(parent, name, css, text = '') {
    const el = document.createElement('span');
    el.className = 'mm-ui-' + name;
    el.style.cssText = css;
    el.textContent = text;
    parent.appendChild(el);
    return el;
  }

  // GSAP can suppress callbacks when seeking. Property setters still run. Each
  // widget owns its own descendants and reconstructs them from the absolute time.
  function sample(tl, start, duration, paint) {
    positive(duration, 'duration');
    const state = { set progress(u) { paint(Number(u)); }, get progress() { return 0; } };
    paint(0);
    tl.fromTo(state, { progress: 0 }, { progress: 1, duration, ease: 'none', immediateRender: false }, start);
  }

  function type(tl, target, { at = 0, duration = 0.8, text, caret = false } = {}) {
    const el = element(target), start = time(at);
    text ??= el.textContent;
    if (typeof text !== 'string') fail('type needs plain text');
    const ends = [0, ...Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text), g => g.index + g.segment.length)];
    el.replaceChildren();
    const run = add(el, 'text', '');
    const cursor = caret && add(el, 'caret', `display:inline-block;vertical-align:-.12em;margin-left:.08em;width:.09em;height:1em;background:${accent}`);
    sample(tl, start, duration, u => {
      const length = Math.floor(u * (ends.length - 1) + 1e-6);
      run.textContent = text.slice(0, ends[length]);
      if (cursor) cursor.style.opacity = u > 0 && u < 1 ? '1' : '0';
    });
    return el;
  }

  function terminal(tl, target, { lines, prompt = '›' } = {}) {
    const el = element(target);
    el.replaceChildren();
    const body = add(el, 'terminal', panel + 'display:grid;gap:.28em;padding:1em 1.2em;font-family:var(--mm-ui-mono,monospace);line-height:1.4');
    for (const line of list(lines, 'lines')) {
      if (typeof line?.text !== 'string') fail('terminal lines need text');
      const start = time(line.at);
      const row = add(body, 'line', 'display:flex;white-space:pre;min-height:1.4em');
      if (!line.output) add(row, 'prompt', `margin-right:.65em;color:${accent}`, prompt);
      const run = add(row, 'run', line.output ? `color:${dim}` : '', line.text);
      if (!line.output) type(tl, run, { at: start, duration: line.duration, caret: true });
      tl.fromTo(row, { opacity: 0 }, { opacity: 1, duration: 0.075, ease: 'power1.out' }, start);
    }
    return el;
  }

  function menu(tl, target, { items, at = 0, duration = 0.2, selections = [] } = {}) {
    const el = element(target), start = time(at);
    positive(duration, 'duration');
    el.replaceChildren();
    const body = add(el, 'menu', panel + 'display:grid;gap:.12em;padding:.35em');
    const rows = list(items, 'items').map(text => {
      if (typeof text !== 'string') fail('menu items must be strings');
      return add(body, 'item', 'display:block;padding:.45em .8em;border-radius:.35em;white-space:nowrap', text);
    });
    tl.fromTo(body, { opacity: start === 0 ? 1 : 0, yPercent: -6, scale: 0.96, transformOrigin: '50% 0%' },
      { opacity: 1, yPercent: 0, scale: 1, duration, ease: 'power2.out' }, start);
    let previous = start;
    for (const pick of selections) {
      const when = time(pick.at);
      if (when < previous || !Number.isInteger(pick.index) || !rows[pick.index]) fail('menu selections need ordered times after opening and a valid zero-based index');
      previous = when;
      // Separate zero-duration tweens also restore the previous row on a reverse seek.
      for (const [i, row] of rows.entries()) {
        tl.set(row, { backgroundColor: i === pick.index ? accent : 'transparent',
          color: i === pick.index ? 'var(--mm-ui-selected,#101820)' : 'var(--mm-ui-ink,#f6f7f9)' }, when);
      }
      if (pick.press !== undefined) {
        const contact = time(pick.press);
        if (contact < when) fail('menu press cannot precede selection');
        const down = Math.min(0.08, contact);
        tl.fromTo(rows[pick.index], { scale: 1 }, { scale: 0.95, duration: down, ease: 'power2.in', immediateRender: false }, contact - down);
        tl.fromTo(rows[pick.index], { scale: 0.95 }, { scale: 1, duration: 0.12, ease: 'power2.out', immediateRender: false }, contact);
        tl.fromTo(rows[pick.index], { filter: 'brightness(0.72)' }, { filter: 'brightness(1)', duration: 0.16, ease: 'power2.in', immediateRender: false }, contact);
        previous = contact;
      }
    }
    return el;
  }

  function chart(tl, target, { bars, at = 0, duration = 0.6, stagger = 0.08, max } = {}) {
    const el = element(target), start = time(at);
    positive(duration, 'duration');
    if (!Number.isFinite(stagger) || stagger < 0) fail('stagger must be nonnegative');
    for (const bar of list(bars, 'bars')) {
      if (typeof bar?.label !== 'string' || !Number.isFinite(bar.value) || bar.value < 0) fail('bars need a label and a finite nonnegative value');
    }
    max ??= Math.max(1, ...bars.map(bar => bar.value));
    positive(max, 'max');
    if (bars.some(bar => bar.value > max)) fail('chart max must include all values');
    el.replaceChildren();
    const body = add(el, 'chart', 'display:grid;grid-template-columns:max-content 1fr max-content;align-items:center;gap:.6em .85em;font-variant-numeric:tabular-nums');
    for (const [i, bar] of bars.entries()) {
      add(body, 'label', '', bar.label);
      const track = add(body, 'track', 'display:block;height:.65em;border-radius:.25em;background:var(--mm-ui-track,#8795a331)');
      const fill = add(track, 'fill', `display:block;height:100%;border-radius:inherit;background:${accent};width:${bar.value / max * 100}%`);
      const value = add(body, 'value', 'text-align:right', String(bar.value));
      const when = start + i * stagger;
      // Clip a fixed-width bar. A composited scale tween can rasterize the
      // rounded tip differently depending on which end was rendered first.
      sample(tl, when, duration, u => {
        fill.style.clipPath = `inset(0 ${(1 - u) ** 3 * 100}% 0 0 round .25em)`;
      });
      tl.fromTo(value, { opacity: 0 }, { opacity: 1, duration: duration * 0.5 }, when + duration * 0.5);
    }
    return el;
  }

  // The hotspot is the origin. Supply [x,y] in parent pixels or a stationary
  // target's selector. Resolve selectors once, before animating those targets.
  function cursor(tl, target, { from, moves, size = 32 } = {}) {
    const el = element(target);
    positive(size, 'cursor size');
    el.replaceChildren();
    Object.assign(el.style, { position: 'absolute', top: '0', left: '0', width: size + 'px', height: size + 'px', pointerEvents: 'none' });
    const point = p => {
      if (Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) return p;
      if (typeof p !== 'string' || !el.offsetParent) fail('cursor points need [x,y] or a stationary target selector inside a visible parent');
      const box = element(p).getBoundingClientRect(), parent = el.offsetParent, base = parent.getBoundingClientRect();
      return [box.x + box.width / 2 - base.x - parent.clientLeft, box.y + box.height / 2 - base.y - parent.clientTop];
    };
    const arrow = add(el, 'arrow', 'position:absolute;inset:0;transform-origin:0 0;color:var(--mm-ui-pointer,#fff);filter:drop-shadow(0 2px 3px #1116)');
    arrow.innerHTML = '<svg width="100%" height="100%" viewBox="0 0 32 32" overflow="visible" aria-hidden="true"><path fill="currentColor" stroke="#151821" stroke-width="1.55" stroke-linejoin="round" d="M0 0 L7.2 26 L12.7 18.8 L19.7 30 L25 26.7 L18 15.9 L27 14.6 Z"/></svg>';
    const ring = add(el, 'ripple', `position:absolute;left:-75%;top:-75%;width:150%;height:150%;box-sizing:border-box;border:${Math.max(1, size / 14)}px solid var(--mm-ui-ripple,${accent});border-radius:50%`);
    // The expanding circle is deliberately centered on the top-left hotspot.
    ring.setAttribute('data-layout-allow-overflow', '');
    let origin = point(from), last = 0;
    const path = list(moves, 'moves').map(move => {
      const end = time(move.at), duration = positive(move.duration ?? 0.4, 'move duration'), start = end - duration;
      if (start < last - 1e-7) fail('cursor moves must be ordered, non-overlapping and start within the film');
      const step = { start, end, duration, from: origin, to: point(move.to), click: move.click === true };
      last = end;
      origin = step.to;
      return step;
    });
    const total = last + (path.at(-1).click ? 0.32 : 0);
    sample(tl, 0, total, u => {
      const t = u * total;
      let [x, y] = path[0].from, press = 0, ripple = 1;
      for (const step of path) {
        if (t < step.start) break;
        const p = clamp((t - step.start) / step.duration), k = p * p * (3 - 2 * p);
        x = step.from[0] + k * (step.to[0] - step.from[0]);
        y = step.from[1] + k * (step.to[1] - step.from[1]);
        if (step.click) {
          const dt = t - step.end;
          press = Math.max(press, clamp(1 - Math.abs(dt) / (dt < 0 ? 0.075 : 0.12)));
          if (dt >= -1e-5) ripple = clamp(dt / 0.32);
        }
      }
      el.style.transform = `translate(${x}px,${y}px)`;
      arrow.style.transform = `scale(${1 - 0.14 * press})`;
      ring.style.transform = `scale(${0.18 + 0.82 * (1 - (1 - ripple) ** 2)})`;
      ring.style.opacity = String((1 - ripple) ** 2);
    });
    return el;
  }

  global.MotionUI = Object.freeze({ type, terminal, menu, chart, cursor });
})(globalThis);
