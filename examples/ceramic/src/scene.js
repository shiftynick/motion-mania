const tl = gsap.timeline({ paused: true });
const { at } = MotionClock;
// Keep the pointer in the switch's coordinate system as fonts and media load.
const views = document.getElementById('views');
const unit = Math.min(innerWidth, innerHeight) / 100;
const x = views.clientWidth * 0.89;
const y = views.clientHeight * 0.54;
MotionUI.cursor(tl, '#pointer', {
  from: [x - 38 * unit, y + 17 * unit], size: 4.1 * unit,
  moves: [{ to: [x, y], at: 'turn', duration: 1.1, click: true }],
});
tl.to('#pointer', { opacity: 0, duration: 0.2 }, at('turn', 6));
tl.fromTo('#pill', { xPercent: 0 }, { xPercent: 100, duration: 0.32, ease: 'power3.inOut' }, at('turn'));
// The video sits above both stills. Switch the underlying pose while it is covered.
tl.set('#last', { opacity: 1 }, at('rise'));
window.__timelines = { ceramic: tl };
