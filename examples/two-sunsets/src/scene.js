const root = document.getElementById('film');
const W = Number(root.dataset.width), H = Number(root.dataset.height), fps = Number(root.dataset.fps), duration = Number(root.dataset.duration);
const short = Math.min(W, H), rem = short / 67.5, tall = H > W;
document.documentElement.style.fontSize = `${rem}px`;
const tl = gsap.timeline({ paused: true });
const smooth = x => { const y = Math.min(1, Math.max(0, x)); return y * y * (3 - 2 * y); };

for (const id of ['world', 'light', 'ink']) Object.assign(document.getElementById(id), { width: W, height: H });
Object.assign(document.getElementById('beside'), tall ? { width: W, height: H / 2 } : { width: W / 2, height: H });

// Where the Sun sits in each photograph, as a fraction of the image, and the image's shape.
const photo = { earth: { aspect: 3072 / 2030, sun: [0.392, 0.463] }, layers: { aspect: 2880 / 1912, sun: [0.546, 0.623] }, mars: { aspect: 1344 / 1080, sun: [0.345, 0.589] } };

// Frame a photograph so its Sun lands on a chosen point. Sampling the path keeps it there while zooming.
function hold(name, frame, keys) {
  const { aspect, sun } = photo[name], path = [];
  for (let i = 0; i + 1 < keys.length; i++) {
    const p = keys[i], n = keys[i + 1], steps = Math.ceil((n.at - p.at) * 20), ease = gsap.parseEase(n.ease || 'sine.inOut');
    for (let k = i ? 1 : 0; k <= steps; k++) {
      const u = ease(k / steps), zoom = p.zoom * (n.zoom / p.zoom) ** u, point = [0, 1].map(j => p.point[j] + (n.point[j] - p.point[j]) * u);
      const [, , w, h] = MotionFX.viewRect({ x: 0.5, y: 0.5, zoom }, aspect, frame);
      path.push({ at: p.at + (n.at - p.at) * k / steps, x: sun[0] - (point[0] - 0.5) * w, y: sun[1] - (point[1] - 0.5) * h, zoom, ease: 'none' });
    }
  }
  return path;
}

const sun = [0.5, 0.42], horizon = [0.5, tall ? 0.56 : 0.62], aside = tall ? [0.5, 0.7] : [0.75, 0.42];
MotionFX.plates(tl, '#world', { fps, duration, plates: [
  { image: '#earth', view: hold('earth', W / H, [{ at: 0, zoom: tall ? 2.6 : 3.4, point: sun }, { at: 3.9, zoom: tall ? 1.3 : 1.4, point: sun, ease: 'power2.out' }]) },
  { image: '#mars', view: hold('mars', W / H, [{ at: 3.1, zoom: 2.1, point: sun }, { at: 6.7, zoom: 1.6, point: sun, ease: 'sine.out' }]), enter: { effect: 'front', at: 3.15, duration: 0.8, origin: sun, cell: Math.round(short / 90), jitter: 0.07, softness: 0.05, rim: '#ffa04d', rimWidth: 0.07 } },
  { image: '#layers', view: hold('layers', W / H, [{ at: 6, zoom: 1.32, point: horizon }, { at: 10.6, zoom: 1.2, point: horizon, ease: 'sine.out' }]), enter: { effect: 'bands', at: 6.05, duration: 0.55, strips: 7, alternate: true, lag: 0.35 } },
  { image: '#mars', view: hold('mars', W / H, [{ at: 9.9, zoom: 1.7, point: sun }, { at: 13.45, zoom: 1.9, point: sun }, { at: 14.35, zoom: tall ? 1.6 : 2.2, point: aside, ease: 'power3.inOut' }]), enter: { effect: 'split', at: 10, duration: 0.6, axis: 'y', pivot: horizon[1], bend: 0.3 } },
] });
const besideSun = tall ? [0.5, 0.5] : [0.5, 0.42];
MotionFX.plates(tl, '#beside', { fps, duration, plates: [{ image: '#earth', view: hold('earth', tall ? W / (H / 2) : W / 2 / H, [{ at: 0, zoom: 1.45, point: besideSun }, { at: 20, zoom: 1.45, point: besideSun }]) }] });
const off = tall ? { x: 0, y: -H / 2 - 4 } : { x: -W / 2 - 4, y: 0 };
tl.fromTo('#beside', { x: off.x, y: off.y }, { x: 0, y: 0, duration: 0.8, ease: 'power3.inOut' }, 13.55);

// Light, drawn as short exposed streaks. Every dot's path is fixed at build time.
const colors = { blue: '#3d8bff', orange: '#ff8a2b', gold: '#ffc36b', red: '#ff5426' };
const canvas = document.getElementById('light'), pen = canvas.getContext('2d');
const rand = MotionFX.random(956), between = (a, b) => a + (b - a) * rand();
const beam = Array.from({ length: 1100 }, (_, i) => {
  const blue = i % 2 === 0;
  return { blue, born: between(5.2, 9.7), lane: 0.062 * short + (rand() + rand() - 1) * 0.034 * short, turn: between(0.1, 0.72), angle: between(-2.55, -0.6), color: blue ? colors.blue : rand() < 0.75 ? colors.orange : colors.gold, size: between(5, 9) * short / 1080 };
});
const crossing = 1.9;
const inBeam = (dot, t) => {
  const u = (t - dot.born) / crossing;
  if (u < 0 || u > 1.15) return null;
  const x = u * 1.06 * W - 0.03 * W, y = horizon[1] * H + dot.lane;
  if (!dot.blue || u < dot.turn) return [x, y, 1];
  const since = (u - dot.turn) * crossing, travel = 0.5 * short * (1 - Math.exp(-1.5 * since));
  return [(dot.turn * 1.06 - 0.03) * W + Math.cos(dot.angle) * travel, y + Math.sin(dot.angle) * travel, 1 - smooth(since / 1.25)];
};
const rays = Array.from({ length: 1300 }, (_, i) => {
  const blue = i % 2 === 0;
  return { blue, born: between(9.4, 13.4), angle: between(0, 2 * Math.PI), reach: (blue ? between(0.05, 0.17) : between(0.3, 1.05)) * short, color: blue ? colors.blue : rand() < 0.7 ? colors.red : colors.orange, size: between(5, 9) * short / 1080 };
});
const fromSun = (dot, t) => {
  const u = (t - dot.born) / 1.5;
  if (u < 0 || u > 1) return null;
  const r = 0.03 * short + dot.reach * (1 - (1 - u) ** 2);
  return [sun[0] * W + Math.cos(dot.angle) * r, sun[1] * H + Math.sin(dot.angle) * r, smooth(u / 0.12) * (1 - smooth((u - 0.6) / 0.4))];
};
MotionFX.onSeek(tl, duration, t => {
  pen.clearRect(0, 0, W, H);
  const scenes = [[beam, inBeam, smooth((t - 6.35) / 0.35) * (1 - smooth((t - 9.85) / 0.2))], [rays, fromSun, smooth((t - 10.45) / 0.3) * (1 - smooth((t - 13.4) / 0.25))]];
  pen.lineCap = 'round';
  for (const [dots, place, visible] of scenes) {
    if (!visible) continue;
    for (const dot of dots) {
      const now = place(dot, t), next = place(dot, t + 0.5 / fps);
      if (!now || !next || now[2] <= 0) continue;
      pen.globalAlpha = now[2] * visible; pen.strokeStyle = dot.color; pen.lineWidth = dot.size;
      pen.beginPath(); pen.moveTo(now[0], now[1]); pen.lineTo(next[0] + 0.01, next[1]); pen.stroke();
    }
  }
  pen.globalAlpha = 1;
}, { settle: true });

const enter = { y: 1.4 * rem, blur: 0.45 * rem, duration: 0.3 };
MotionFX.focus(tl, '#l1', 0.35, enter);
tl.to('#l1', { opacity: 0, duration: 0.12 }, 3.03);
MotionFX.focus(tl, '#l2', 3.75, enter);
tl.to('#l2', { opacity: 0, duration: 0.12 }, 5.93);
MotionFX.focus(tl, '#l3', 6.5, enter);
tl.to('#l3', { opacity: 0, duration: 0.12 }, 8.4);
MotionFX.focus(tl, '#l4', 8.55, enter);
tl.to('#l4', { opacity: 0, duration: 0.12 }, 9.88);
MotionFX.focus(tl, '#l5', 10.4, enter);
tl.to('#l5', { opacity: 0, duration: 0.12 }, 11.95);
MotionFX.focus(tl, '#l6', 12.1, enter);
tl.to('#l6', { opacity: 0, duration: 0.12 }, 13.43);

// Light leaves both Suns and meets as the first half of the last line.
const suns = tall ? [[0.5, 0.25], [0.5, 0.7]] : [[0.25, 0.42], [0.75, 0.42]];
MotionFX.transfer(tl, '#ink', {
  duration, at: 14.6, travel: 0.85, color: '#fff7ec', count: 9000, seed: 19, stagger: 0.2, bend: [0, tall ? 0 : -0.05 * H], spread: 0.012 * short, size: 2.6 * short / 1080,
  from: (c, w, h) => { for (const [x, y] of suns) { c.beginPath(); c.arc(x * w, y * h, 0.035 * short, 0, 2 * Math.PI); c.fill(); } },
  to: (c, w, h) => { c.font = `500 ${(tall ? 7 : 6) * rem}px Inter`; c.letterSpacing = `${-0.12 * rem}px`; c.textAlign = 'center'; c.fillText('Same Sun.', w / 2, h * (tall ? 0.405 : 0.775)); },
});
tl.fromTo('#ink', { opacity: 0 }, { opacity: 1, duration: 0.25 }, 14.4);
MotionFX.focus(tl, '#l8', 15.9, enter);
if (tall) tl.to('.scrim', { opacity: 0, duration: 0.4 }, 13.55);
tl.fromTo('.place', { opacity: 0 }, { opacity: 1, duration: 0.3, stagger: 0.08 }, 14.2);
tl.fromTo('#credits', { opacity: 0 }, { opacity: 0.8, duration: 0.4 }, 16.6);
MotionFX.motionBlur(tl, '#beside', { fps, duration, jump: 0.6 });
window.__timelines = window.__timelines || {};
window.__timelines['motion-mania'] = tl;
