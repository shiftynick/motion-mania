/*! Motion Mania FX: seekable image transitions, ink transfer and motion blur for paused GSAP timelines.
 *
 * MIT License. Copyright (c) 2026 Motion Mania contributors.
 * The coarse, front, split and bands transitions, their timing, and the ink transfer are reworked for
 * the browser from Cinetic Studio's fx.py (https://github.com/Leonxlnx/cinetic).
 * MIT License. Copyright (c) 2026 Leonxlnx.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
 * associated documentation files (the "Software"), to deal in the Software without restriction,
 * including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense,
 * and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so,
 * subject to the following conditions: The above copyright notice and this permission notice shall be
 * included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS",
 * WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
 * MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS
 * OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
 * CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR
 * OTHER DEALINGS IN THE SOFTWARE.
 */
(function (global) {
  'use strict';
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const smooth = x => { const y = clamp(x); return y * y * (3 - 2 * y); };
  const fail = message => { throw new Error(`MotionFX: ${message}`); };
  const element = target => (typeof target === 'string' ? document.querySelector(target) : target) || fail(`no element matches ${target}`);
  const positive = (value, name) => Number.isFinite(value) && value > 0 ? value : fail(`${name} must be a positive number`);

  // Seeded generator. Consume it once while building, never while seeking.
  function random(seed = 1) {
    let a = seed >>> 0;
    return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }

  // motionBlur visits every frame while building. Nothing needs drawing during that pass.
  let measuring = false;

  // Call draw(seconds) whenever the timeline renders, including reverse and random seeks. The drawn
  // state must depend on that time alone. With settle, a burst of seeks draws once, at the end
  // of the current task and before any capture: with audio present, HyperFrames steps through the whole film before its first capture.
  function onSeek(tl, duration, draw, { settle = false } = {}) {
    let now = 0, queued = false;
    const paint = () => { queued = false; draw(now); };
    const clock = {};
    Object.defineProperty(clock, 'time', { enumerable: true, get: () => now, set: value => {
      now = Number(value);
      if (measuring) return;
      if (!settle) draw(now);
      else if (!queued) { queued = true; queueMicrotask(paint); }
    } });
    tl.fromTo(clock, { time: 0 }, { time: duration, duration, ease: 'none', immediateRender: false }, 0);
    draw(0);
    return () => draw(now);
  }

  const vertex = 'attribute vec2 p;varying vec2 uv;void main(){uv=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}';
  const fragment = `precision highp float;
varying vec2 uv;uniform sampler2D a,b;uniform vec4 va,vb;uniform vec2 size,origin;uniform vec3 rim;
uniform float t[16];uniform int count,effect;uniform float cell,peak,soft,width,jitter,seed,pivot,bend,roll,lag,strips,sgn,vertical,glow,luma;
float sm(float x){x=clamp(x,0.,1.);return x*x*(3.-2.*x);}
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031+seed*.0137);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 A(vec2 p){return texture2D(a,va.xy+(p-.5)*va.zw).rgb;}
vec3 B(vec2 p){return texture2D(b,vb.xy+(p-.5)*vb.zw).rgb;}
vec3 blockOf(vec2 p,float c,float second){
  vec2 o=origin*size,k=floor((p*size-o)/c)*c+o;vec3 s=vec3(0.);
  for(int i=0;i<4;i++)for(int j=0;j<4;j++){vec2 q=clamp((k+(vec2(float(i),float(j))+.5)*c/4.)/size,0.,1.);s+=second>.5?B(q):A(q);}
  return s/16.;}
vec3 coarse(float u){
  float second=u<peak?0.:1.,r=u<peak?u/peak:(1.-u)/(1.-peak),e=r*log2(cell),lo=exp2(floor(e)),hi=min(cell,lo*2.);
  vec3 x=lo<1.5?(second>.5?B(uv):A(uv)):blockOf(uv,lo,second);
  return hi<=lo?x:mix(x,blockOf(uv,hi,second),sm((e-floor(e))));}
vec3 front(float u){
  vec2 q=uv*size,k=cell>1.?(floor(q/cell)+.5)*cell:q,n=k/size;float d;
  if(luma>.5)d=1.-dot(B(n),vec3(.2126,.7152,.0722));
  else if(luma<-.5)d=dot(n-.5,origin)/max(.0001,abs(origin.x)+abs(origin.y))+.5;
  else{vec2 far=max(origin,1.-origin)*size;d=distance(k,origin*size)/length(far);}
  d=(d+jitter*hash(floor(q/cell)))/(1.+jitter);
  float m=max(soft*.5,width),x=(1.+2.*m)*u-m-d,cover=soft>0.?sm(.5+x/soft):step(0.,x);
  vec3 c=mix(A(uv),B(uv),cover);
  if(width>0.){float r=sm(1.-abs(x)/width),h=exp(-abs(x)/width*1.6)*.55;c=1.-(1.-c)*(1.-rim*clamp(r+h,0.,1.)*glow);}
  return c;}
vec3 split(float u){
  vec2 p=vertical>.5?uv.yx:uv;float v=p.y*2.-1.,x=p.x-pivot,o=sm(u+bend*u*(1.-u)*(1.-2.*v*v));
  float gap=x<0.?pivot*o:(1.-pivot)*o,dist=abs(x)-gap;
  if(dist<0.)return B(uv);
  float near=clamp(1.-dist/.16,0.,1.),s=gap-min(gap,.16)*roll*near*4.*u*(1.-u);
  vec2 q=vec2(p.x+(x<0.?s:-s),p.y);q=clamp(q,0.,1.);return A(vertical>.5?q.yx:q);}
vec3 bands(float u){
  vec2 p=vertical>.5?uv.yx:uv;float i=min(floor(p.y*strips),strips-1.),z=strips>1.?i/(strips-1.):0.;
  float dir=sgn==0.?(mod(i,2.)<.5?1.:-1.):sgn,w=sm((u-lag*z)/(1.-lag)),x=p.x-dir*w;
  if(x>=0.&&x<=1.){vec2 q=vec2(x,p.y);return A(vertical>.5?q.yx:q);}
  vec2 q=vec2(x+dir,p.y);return B(vertical>.5?q.yx:q);}
void main(){
  vec3 c=vec3(0.);
  for(int i=0;i<16;i++){if(i>=count)break;float u=t[i];
    c+=u<=0.?A(uv):u>=1.?B(uv):effect==1?coarse(u):effect==2?front(u):effect==3?split(u):effect==4?bands(u):(u<.5?A(uv):B(uv));}
  gl_FragColor=vec4(c/float(count),1.);}`;
  const effects = { cut: 0, coarse: 1, front: 2, split: 3, bands: 4 };

  function shader(gl, kind, source) {
    const s = gl.createShader(kind);
    gl.shaderSource(s, source); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) fail(gl.getShaderInfoLog(s));
    return s;
  }

  function hex(color) {
    const m = /^#([0-9a-f]{6})$/i.exec(color) || fail(`use a #rrggbb color, got ${color}`);
    return [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255);
  }

  /** Is a plate framed fully inside its image? View x/y is the image point (0..1) shown at frame center. */
  function viewRect(view, imageAspect, frameAspect) {
    const cover = imageAspect > frameAspect ? [frameAspect / imageAspect, 1] : [1, imageAspect / frameAspect];
    const w = cover[0] / view.zoom, h = cover[1] / view.zoom;
    return [clamp(view.x, w / 2, 1 - w / 2), clamp(view.y, h / 2, 1 - h / 2), w, h];
  }

  function viewAt(keys, time) {
    if (time <= keys[0].at) return keys[0];
    for (let i = 1; i < keys.length; i++) {
      const p = keys[i - 1], n = keys[i];
      if (time > n.at) continue;
      const u = gsap.parseEase(n.ease || 'sine.inOut')((time - p.at) / (n.at - p.at));
      // Geometric zoom: equal time covers equal relative scale.
      return { x: p.x + (n.x - p.x) * u, y: p.y + (n.y - p.y) * u, zoom: p.zoom * (n.zoom / p.zoom) ** u };
    }
    return keys[keys.length - 1];
  }

  /** Draw a sequence of image plates on one canvas with transitions between them. */
  function plates(tl, target, { fps, shutter = 0.5, samples = 8, plates: list, duration }) {
    const canvas = element(target);
    positive(fps, 'fps'); positive(duration, 'duration');
    if (!Array.isArray(list) || !list.length) fail('plates needs at least one image');
    if (!(shutter >= 0 && shutter <= 1) || !Number.isInteger(samples) || samples < 1 || samples > 16) fail('shutter must be 0..1 and samples an integer from 1 to 16');
    const width = canvas.width, height = canvas.height;
    let end = 0;
    const items = list.map((plate, i) => {
      const image = element(plate.image), enter = { effect: 'cut', at: 0, duration: 0, ...plate.enter };
      if (!(enter.effect in effects)) fail(`unknown effect ${enter.effect}; use ${Object.keys(effects).join(', ')}`);
      if (i && (!(enter.at >= end) || !(enter.duration >= 0))) fail(`plate ${i + 1} must enter at or after ${end}s, once the previous transition has finished`);
      if (i) end = enter.at + enter.duration;
      const view = (Array.isArray(plate.view) ? plate.view : [plate.view || {}]).map(v => ({ at: 0, x: 0.5, y: 0.5, zoom: 1, ...v }));
      if (view.some((v, k) => !(v.zoom >= 1) || (k && !(v.at > view[k - 1].at)))) fail(`plate ${i + 1} view needs increasing times and zoom >= 1`);
      return { image, enter, view };
    });
    // Chrome can drop an opaque canvas that another one partly covers. The shader always writes alpha 1.
    const gl = canvas.getContext('webgl', { alpha: true, antialias: false, preserveDrawingBuffer: true }) || fail('WebGL is unavailable');
    const program = gl.createProgram();
    gl.attachShader(program, shader(gl, gl.VERTEX_SHADER, vertex)); gl.attachShader(program, shader(gl, gl.FRAGMENT_SHADER, fragment));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) fail(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(program, 0, 'p'); gl.linkProgram(program); gl.useProgram(program);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.viewport(0, 0, width, height);
    const at = name => gl.getUniformLocation(program, name), one = (name, v) => gl.uniform1f(at(name), v);
    gl.uniform1i(at('a'), 0); gl.uniform1i(at('b'), 1); gl.uniform2f(at('size'), width, height);
    const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const textures = new Map();
    const texture = image => {
      if (textures.has(image)) return textures.get(image);
      if (Math.max(image.naturalWidth, image.naturalHeight) > limit) fail(`image exceeds the ${limit}px texture limit`);
      const handle = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, handle);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
      for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      textures.set(image, handle);
      return handle;
    };
    const ready = item => item.image.complete && item.image.naturalWidth > 0;
    const bind = (slot, item, time) => {
      const handle = texture(item.image);
      gl.activeTexture(slot ? gl.TEXTURE1 : gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, handle);
      gl.uniform4fv(at(slot ? 'vb' : 'va'), viewRect(viewAt(item.view, time), item.image.naturalWidth / item.image.naturalHeight, width / height));
    };
    let drawn = '';
    const redraw = onSeek(tl, duration, time => {
      let i = 0;
      while (i + 1 < items.length && time >= items[i + 1].enter.at - 1e-6) i++;
      const next = items[i], e = next.enter, moving = i > 0 && time < e.at + e.duration - 1e-6, before = moving ? items[i - 1] : next;
      if (!ready(next) || !ready(before)) return;
      // Samples stay inside one frame's open shutter, so exposure never crosses a frame boundary.
      const blur = moving && (e.effect === 'split' || e.effect === 'bands' || e.effect === 'front') ? samples : 1;
      const ease = gsap.parseEase(e.ease || 'none');
      const t = moving ? Array.from({ length: blur }, (_, k) => ease(clamp((time - e.at + shutter * k / blur / fps) / e.duration))) : [1];
      // Renderers seek the same frame more than once. Skip the draw when nothing would change.
      const state = JSON.stringify([i, moving, viewAt(before.view, time), viewAt(next.view, time), t]);
      if (state === drawn) return;
      drawn = state;
      // Upload before binding: a first upload binds its texture to whichever slot is active.
      texture(before.image); texture(next.image);
      bind(0, before, time); bind(1, next, time);
      gl.uniform1fv(at('t[0]'), new Float32Array(16).map((_, k) => t[k] ?? 1)); gl.uniform1i(at('count'), t.length); gl.uniform1i(at('effect'), effects[e.effect]);
      const o = e.origin || [0.5, 0.5], d = e.direction;
      gl.uniform2f(at('origin'), ...(e.effect === 'front' && e.order === 'direction' ? d || [1, 0] : o));
      one('luma', e.order === 'light' ? 1 : e.order === 'direction' ? -1 : 0);
      one('cell', Math.max(1, e.cell ?? (e.effect === 'coarse' ? 48 : 1))); one('peak', e.peak ?? 0.42);
      one('soft', e.softness ?? 0.03); one('width', e.rim ? e.rimWidth ?? 0.05 : 0); gl.uniform3fv(at('rim'), hex(e.rim || '#ffffff')); one('glow', e.glow ?? 0.85);
      one('jitter', e.jitter ?? 0); one('seed', e.seed ?? 1); one('pivot', e.pivot ?? 0.5); one('bend', e.bend ?? 0.24); one('roll', e.roll ?? 0.4);
      one('lag', e.lag ?? 0.42); one('strips', e.strips ?? 5); one('sgn', e.alternate ? 0 : e.reverse ? -1 : 1); one('vertical', e.axis === 'y' ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }, { settle: true });
    for (const { image } of items) if (!ready({ image })) image.addEventListener('load', redraw, { once: true });
    return { redraw };
  }

  /** Break one drawn silhouette into points and land them in another. from/to are (context, w, h) => draw. */
  function transfer(tl, target, { from, to, at, travel, duration, color = '#ffffff', count = 2600, seed = 1, stagger = 0.25, bend = [0, -18], spread = 5, size = 2.2 }) {
    const canvas = element(target), context = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
    positive(travel, 'travel'); positive(duration, 'duration');
    if (!Number.isFinite(at) || at < 0 || !(stagger >= 0 && stagger < 1) || !Number.isInteger(count) || count < 1 || count > 60000) fail('transfer needs at >= 0, stagger in [0,1) and 1..60000 points');
    let built = null, drawn = null;
    const mask = draw => {
      const layer = document.createElement('canvas');
      layer.width = w; layer.height = h;
      const c = layer.getContext('2d', { willReadFrequently: true });
      c.fillStyle = c.strokeStyle = color; draw(c, w, h);
      const pixels = c.getImageData(0, 0, w, h).data, ink = [];
      for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (pixels[(y * w + x) * 4 + 3] > 96) ink.push([x, y]);
      return { layer, ink };
    };
    const spreadBits = n => { n = (n | n << 8) & 0xff00ff; n = (n | n << 4) & 0xf0f0f0f; n = (n | n << 2) & 0x33333333; return (n | n << 1) & 0x55555555; };
    const near = ([x, y], box) => (spreadBits(Math.floor((x - box[0]) / box[2] * 65535)) | spreadBits(Math.floor((y - box[1]) / box[3] * 65535)) << 1) >>> 0;
    const pick = (ink, rand) => {
      const xs = ink.map(p => p[0]), ys = ink.map(p => p[1]), low = l => l.reduce((m, v) => Math.min(m, v), Infinity), high = l => l.reduce((m, v) => Math.max(m, v), -Infinity);
      const box = [low(xs), low(ys), Math.max(1, high(xs) - low(xs)), Math.max(1, high(ys) - low(ys))];
      // Neighbors in one shape stay neighbors in the other.
      const order = ink.map(p => [near(p, box), p]).sort((p, q) => p[0] - q[0]).map(p => p[1]);
      return Array.from({ length: count }, (_, i) => { const p = order[Math.min(order.length - 1, Math.floor((i + rand()) / count * order.length))]; return [p[0] + rand(), p[1] + rand()]; });
    };
    const build = () => {
      const a = mask(from), b = mask(to), rand = random(seed);
      if (!a.ink.length || !b.ink.length) return null;
      const start = pick(a.ink, rand), stop = pick(b.ink, rand);
      const minX = start.reduce((m, p) => Math.min(m, p[0]), Infinity), span = Math.max(1, start.reduce((m, p) => Math.max(m, p[0]), -Infinity) - minX);
      return { a, b, points: start.map((p, i) => ({ p, q: stop[i], arc: [bend[0] + (rand() + rand() - 1) * 2 * spread, bend[1] + (rand() + rand() - 1) * 2 * spread], delay: stagger * (0.7 * (p[0] - minX) / span + 0.3 * rand()) })) };
    };
    const redraw = onSeek(tl, duration, time => {
      built = built || build();
      const t = clamp((time - at) / travel);
      if (t === drawn) return;
      context.clearRect(0, 0, w, h);
      if (!built) return;
      drawn = t;
      if (t <= 0 || t >= 1) { context.drawImage((t <= 0 ? built.a : built.b).layer, 0, 0); return; }
      const flight = smooth(Math.min(t, 1 - t) / 0.19);
      context.globalAlpha = 1 - flight;
      context.drawImage((t < 0.5 ? built.a : built.b).layer, 0, 0);
      context.globalAlpha = flight; context.fillStyle = color;
      for (const { p, q, arc, delay } of built.points) {
        const u = smooth((t - delay) / (1 - stagger)), lift = 4 * u * (1 - u);
        context.fillRect(p[0] + (q[0] - p[0]) * u + arc[0] * lift - size / 2, p[1] + (q[1] - p[1]) * u + arc[1] * lift - size / 2, size, size);
      }
      context.globalAlpha = 1;
    }, { settle: true });
    // Text masks need their font. Rebuild once it is loaded.
    document.fonts.ready.then(() => { built = null; drawn = null; redraw(); });
    return { redraw };
  }

  /**
   * Blur moving elements along their x/y travel for the time the shutter is open. Call after every tween
   * exists. It reads each frame once while building, then applies a pure function of time.
   */
  function motionBlur(tl, targets, { fps, duration, shutter = 0.5, threshold = 3, jump = 0.25 }) {
    positive(fps, 'fps'); positive(duration, 'duration');
    if (!(shutter > 0 && shutter <= 1)) fail('shutter must be above 0 and at most 1');
    const nodes = gsap.utils.toArray(targets), frames = Math.round(duration * fps), resume = tl.time();
    if (!nodes.length) fail(`motionBlur found no elements for ${targets}`);
    const reach = jump * Math.max(document.documentElement.clientWidth, document.documentElement.clientHeight);
    const position = node => [Number(gsap.getProperty(node, 'x')), Number(gsap.getProperty(node, 'y'))];
    const tracks = nodes.map(() => new Float32Array((frames + 1) * 2));
    measuring = true;
    for (let f = 0; f <= frames; f++) {
      tl.time(Math.min(duration, f / fps), true);
      nodes.forEach((node, i) => tracks[i].set(position(node), f * 2));
    }
    measuring = false;
    tl.time(resume, true);
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.setAttribute('aria-hidden', 'true'); svg.style.position = 'absolute';
    const prefix = `motion-fx-${document.querySelectorAll('[data-motion-fx]').length}`;
    svg.dataset.motionFx = prefix;
    const blurs = nodes.map((_, i) => {
      const filter = document.createElementNS(ns, 'filter'), blur = document.createElementNS(ns, 'feGaussianBlur');
      filter.id = `${prefix}-${i}`; filter.setAttribute('color-interpolation-filters', 'sRGB');
      filter.append(blur); svg.append(filter);
      return { filter, blur };
    });
    document.body.append(svg);
    onSeek(tl, duration, time => {
      const f = clamp(Math.floor(time * fps + 1e-4), 0, frames - 1);
      nodes.forEach((node, i) => {
        const dx = Math.abs(tracks[i][f * 2 + 2] - tracks[i][f * 2]), dy = Math.abs(tracks[i][f * 2 + 3] - tracks[i][f * 2 + 1]);
        // A tiny move needs no blur. A huge one is a reset or a cut, not travel.
        if (Math.max(dx, dy) < threshold || Math.max(dx, dy) > reach) { node.style.filter = ''; return; }
        const sx = dx * shutter / Math.sqrt(12), sy = dy * shutter / Math.sqrt(12), { filter, blur } = blurs[i];
        const px = 5 + 300 * sx / Math.max(1, node.offsetWidth), py = 5 + 300 * sy / Math.max(1, node.offsetHeight);
        filter.setAttribute('x', `${-px}%`); filter.setAttribute('width', `${100 + 2 * px}%`); filter.setAttribute('y', `${-py}%`); filter.setAttribute('height', `${100 + 2 * py}%`);
        blur.setAttribute('stdDeviation', `${sx.toFixed(3)} ${sy.toFixed(3)}`);
        node.style.filter = `url(#${filter.id})`;
      });
    });
    return { elements: nodes.length };
  }

  /** Arrive already readable and settle into focus. Leaves the element sharp. */
  function focus(tl, targets, at, { x = 0, y = 14, blur = 5, duration = 0.18, stagger = 0 } = {}) {
    const proxies = gsap.utils.toArray(targets);
    if (!proxies.length) fail(`focus found no elements for ${targets}`);
    tl.fromTo(proxies, { opacity: 0 }, { opacity: 1, duration: 0.01, stagger, ease: 'none' }, at);
    tl.fromTo(proxies, { x, y, '--fx-focus': `${blur}px` }, { x: 0, y: 0, '--fx-focus': '0px', duration, stagger, ease: 'power3.out' }, at);
    for (const node of proxies) node.style.filter = 'blur(var(--fx-focus, 0px))';
  }

  global.MotionFX = { plates, transfer, motionBlur, focus, onSeek, random, viewRect, viewAt, version: 1 };
})(typeof window === 'undefined' ? globalThis : window);
