const tl = gsap.timeline({ paused: true });
const { at } = MotionClock;
const { width, height } = document.getElementById('film').dataset;
const unit = Math.min(Number(width), Number(height)) / 100;
MotionUI.type(tl, '#phrase', { at: 'question', duration: 0.56 });
MotionUI.menu(tl, '#menu', {
  at: 0, duration: 0.35, items: ['Open preview', 'Run checks', 'View logs'],
  selections: [{ at: at('contact', -9), index: 1, press: 'contact' }],
});
// Land in the empty space on the right of the middle row in both layouts.
const stage = document.getElementById('stage').getBoundingClientRect();
const menu = document.getElementById('menu').getBoundingClientRect();
MotionUI.cursor(tl, '#cursor', {
  size: 5 * unit, from: [menu.right + 4 * unit, Number(height) / 2 + 28 * unit],
  moves: [{ to: [menu.right - 11 * unit, stage.y + stage.height / 2], at: 'contact', duration: 0.8, click: true }],
});
tl.to('#cursor', { opacity: 0, duration: 0.16 }, at('contact', 8));
tl.to('#menu', { opacity: 0, scale: 0.94, duration: 0.2 }, at('contact', 7));
MotionUI.terminal(tl, '#terminal', { lines: [
  { text: 'check --all', at: 'command', duration: 0.8 },
  { text: '✓ 48 passing', at: 'run', output: true },
] });
tl.fromTo('#results', { y: 3 * unit, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3 }, at('command', -5));
MotionUI.chart(tl, '#chart', { at: 'counts', max: 24, duration: 0.8, stagger: 0.15,
  bars: [{ label: 'Unit', value: 24 }, { label: 'API', value: 16 }, { label: 'Browser', value: 8 }],
});
tl.fromTo('#chart', { opacity: 0 }, { opacity: 1, duration: 0.2 }, at('run'));
tl.to('#question', { y: -3 * unit, opacity: 0, duration: 0.2 }, at('verdict', -12));
tl.fromTo('#verdict', { y: 3 * unit, opacity: 0 }, { y: 0, opacity: 1, duration: 0.35, ease: 'power2.out' }, at('verdict'));
window.__timelines = { checks: tl };
