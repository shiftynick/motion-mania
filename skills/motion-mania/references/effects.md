# Transitions, light and motion blur

`assets/vendor/motion-fx.js` adds image transitions, an ink transfer, a focus arrival and motion blur to a paused GSAP timeline. `init` includes it. Add it to an older film with `motion-mania effects --project DIR`, then load it after GSAP and before `scene.js`. The transitions are adapted from Cinetic Studio (MIT); keep the notice in the file header.

Everything is a function of timeline time, so seeks in either direction give the same frame. `examples/two-sunsets` uses the whole library on real photographs.

## Start with the picture

Prefer real material: photographs, product captures, a map, a scan, footage stills. `media search` finds licensed images. Gradients and cards are for interface and labels, not a substitute for a subject. Check that an image is large enough: at 1080p a plate at zoom 1.5 needs about 2900 pixels across to stay sharp.

Then draw the frame halfway through each change. Pick the transition from what the two images share:

| The images share | Try | Starting time |
| --- | --- | --- |
| A point: a sun, a button, a face | `front` from that `origin` | 0.6–0.8s |
| Layers, rows or a timeline | `bands` cut along them | 0.4–0.55s |
| A seam, horizon or opening | `split` at that `pivot` | 0.5–0.6s |
| A subject, but little detail in common | `coarse` with `origin` on the subject | 0.25–0.35s |
| Light: the bright parts should arrive first | `front` with `order: 'light'` | 0.5–0.7s |
| Nothing | `cut`, on the beat | 0 |

One strong transition that belongs to the subject is worth more than five different ones. Let hard cuts do the rest.

## Image plates

```html
<img id="before" src="assets/photos/before.jpg" alt="">
<img id="after" src="assets/photos/after.jpg" alt="">
<canvas id="world" width="1920" height="1080"></canvas>
```

Hide the source images with size and opacity, not `display: none`, so they load. Set the canvas `width` and `height` from the root's dimensions in `scene.js`.

```js
MotionFX.plates(tl, '#world', { fps, duration, plates: [
  { image: '#before', view: [{ at: 0, x: 0.4, y: 0.5, zoom: 2 }, { at: 3, x: 0.5, y: 0.5, zoom: 1.2, ease: 'power2.out' }] },
  { image: '#after', enter: { effect: 'front', at: 3, duration: 0.7, origin: [0.5, 0.42], rim: '#ffa04d' } },
] });
```

- `view` says which image point (`x`, `y`, from 0 to 1) sits at the center of the frame, and the `zoom` (1 covers the frame). It is clamped to the image edge. Give one object or timed keys.
- `front`: `origin`, or `order: 'direction'` with `direction: [x, y]`, or `order: 'light'`. Optional `cell` (pixel blocks), `jitter`, `softness`, `rim` (`#rrggbb` light on the edge), `rimWidth`, `glow`.
- `bands`: `strips`, `lag`, `axis: 'y'` for columns, `alternate` or `reverse`.
- `split`: `pivot`, `axis: 'y'` to open vertically, `bend`, `roll`.
- `coarse`: `cell`, `peak` (when it cuts), `origin`.
- `ease` applies to any of them. A slow-starting ease can leave a visible delay after a musical hit.

`front`, `split` and `bands` average 8 exposures inside each frame (`samples`, `shutter`). Plates accept images only. For a DOM scene, keep its text and interface live above the canvas and transition the image beneath.

## Ink transfer

`MotionFX.transfer(tl, '#ink', { from, to, at, travel, duration, color, count, bend, spread, seed })` breaks one drawn shape into points that land as another. `from` and `to` are `(context, width, height) => { ... }` drawing functions. Use it once, where the same material really becomes something else. Text drawn on a canvas is invisible to copy checks and safe-area checks, so list it in the storyboard and inspect it yourself.

## Motion blur

Call it last, after every tween exists:

```js
MotionFX.motionBlur(tl, '.card, .headline', { fps, duration });
```

It blurs along `x` and `y` travel for a half-open shutter and leaves settled elements untouched. It does not blur rotation or scale, and a diagonal move gets a slightly soft oval rather than a true streak. Moves above a quarter of the frame in one frame count as cuts; raise `jump` for a panel that crosses the screen. It owns the element's `filter`, so do not use it on an element that has another filter or `MotionFX.focus`.

`MotionFX.focus(tl, '#line', at, { y, blur, duration })` brings text in slightly low and soft, then sharp. It is quicker to read than a long slide.

## Your own drawing

`MotionFX.onSeek(tl, duration, draw, { settle: true })` calls `draw(seconds)` when the timeline moves. Use it for particles, diagrams and light. Compute every position from the time and from values fixed at build time with `MotionFX.random(seed)`. Keep `settle: true` for canvases: HyperFrames steps through the whole film before capturing when audio is present, and drawing every step can stall it.

## Prove the hardest one first

Mark the riskiest cut `"hardest": true` in the storyboard and run `motion-mania proof`. It takes about a minute at 1080p60 and writes the cut at film speed, at quarter speed, and as consecutive frames. Look for a flash of the wrong image, a dead pause after the hit, a subject that jumps, and an unreadable halfway frame. Fix those before building the other shots.
