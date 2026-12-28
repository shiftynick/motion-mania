# UI, shared timing, scouting and 3D shots

These commands require Motion Mania 0.7.0 or later. If the CLI is unavailable or older, use `npx --yes motion-mania@0.7.0` in place of `motion-mania`.

## Try a complete UI film

```sh
motion-mania init ./checks --template ui
motion-mania plan --project ./checks
motion-mania frame --project ./checks --at @contact
motion-mania proof --project ./checks --at @run --seconds 0.8
motion-mania review --project ./checks --format all --draft --scout --around @contact,@run
```

The seven-second demo follows a release check from a menu selection to a terminal command, a bar chart and a verdict. Change the `contact` beat and rebuild. Inspect the press, command and effect peak together. The numeric shot boundaries stay where the author placed them.

## One clock for picture and sound

Add `events` at the top level of `storyboard.json` alongside `shots`. This fragment assumes a five-second film at 30 fps.

```json
{
  "bpm": 120,
  "beatOffset": 0,
  "events": {
    "intro": 0.15,
    "hover": { "after": "contact", "offsetFrames": -6 },
    "contact": { "beat": 3 },
    "result": { "after": "contact", "offsetFrames": 12 },
    "settle": { "frame": 100 }
  }
}
```

- A number or `{"at": 0.15}` is seconds. A beat is zero-based and can be fractional. Beat 3 at 120 BPM is 1.5 seconds plus `beatOffset` in seconds.
- Absolute times round to the nearest output frame once. `frame` is a zero-based integer. Any spec can add an integer `offsetFrames`, including negative values. `after` can reference a later declaration. Cycles, missing names and times outside the film fail.
- Names begin with an ASCII letter and may contain letters, digits, hyphens and underscores. Use up to 64 characters per name and 1,000 events per project.
- `plan` reports resolved frame numbers and seconds. `MotionClock.frame('contact')` returns a frame. `MotionClock.at('contact', -2)` returns seconds two frames early. The build exposes the clock before scene scripts when events are present. Use the defined time directly in GSAP, for example `tl.to('#panel', {opacity: 1, duration: 0.2}, MotionClock.at('result'))`.
- Timed clips accept a quoted `data-start="@contact"` in `src/index.html`. The builder replaces it with seconds. Durations, storyboard shot boundaries, review points and ordinary numeric cue times retain their authored values.
- Use `@contact` in CLI time arguments such as `frame --at @contact`, `proof --at @result` and `review --around @hover,@contact,3.5`. UI helpers and cue JSON take the bare event name.

For automatic sound effects, place `cues.json` at the project root.

```json
{
  "seed": 17,
  "cues": [
    { "at": "contact", "effect": "click", "gainDb": -4 },
    { "at": "result", "effect": "pop", "gainDb": -9 }
  ]
}
```

Use a free track inside the composition root. Start this full-length stem at zero so the cue times stay absolute.

```html
<audio id="ui-effects" src="__CUES__" data-start="0"
       data-duration="__DURATION__" data-track-index="3"></audio>
```

Each build generates `mm-cues.wav` at 48 kHz inside its temporary directory. The project source stays intact. `plan` checks these cues and their references. Each isolated effect's peak is placed at its resolved time minus any `leadFrames`. Overlap, trimming at a film boundary and AAC encoding can change the measured mix. Use `sound --project ./checks --input ./checks/cues.json` to save a separate WAV with peak diagnostics and provenance. Re-run that command after retiming if the film references the saved WAV. See [sound](sound.md).

## Components

New projects include `assets/vendor/motion-ui.js`. For an existing project run `motion-mania ui --project ./film`, then load `<script src="assets/vendor/motion-ui.js"></script>` after GSAP and before `scene.js` if needed. The installer preserves edited copies.

All helpers take the film's paused GSAP timeline, a target element or selector, and options. Each returns its target, owns that element's children and can be sought backwards. Use one container per widget. Supply numeric seconds or bare event names for `at`. Durations and stagger are seconds.

```js
const tl = gsap.timeline({ paused: true });
MotionUI.type(tl, '#title', { at: 'intro', text: 'Ready?', duration: 0.45, caret: true });
MotionUI.menu(tl, '#menu', {
  items: ['Preview', 'Run checks', 'Logs'],
  selections: [{ index: 1, at: 'hover', press: 'contact' }],
});
MotionUI.cursor(tl, '#pointer', {
  from: [50, 50], size: 36,
  moves: [{ to: '#action', at: 'contact', duration: 0.45, click: true }],
});
MotionUI.terminal(tl, '#terminal', { lines: [
  { text: 'check', at: 'contact', duration: 0.35 },
  { text: '6 passing', at: 'settle', output: true },
] });
MotionUI.chart(tl, '#chart', {
  at: 'settle', max: 4, duration: 0.45, stagger: 0.08,
  bars: [{ label: 'Unit', value: 4 }, { label: 'API', value: 2 }],
});
window.__timelines = { demo: tl }; // Use the composition's actual ID.
```

- `type` reads existing text when `text` is omitted. It reveals whole graphemes, including joined emoji. Labels and terminal strings are plain text.
- `menu` uses zero-based row indices and ordered selections. `press` is optional. A press darkens and contracts the selected row, then releases.
- `cursor` treats `at` as arrival. Use ordered, non-overlapping moves. The hotspot is the arrow tip. Give coordinates in pixels relative to a positioned parent or use a stationary selector whose center is measured at setup. Let fonts settle before measuring. For transformed or responsive layouts, position the pointer inside the target's coordinate system and use explicit local points. Leave labels visible during the press.
- `terminal` types inputs with a caret. An output row appears at its cue. Change the prompt with `prompt`.
- `chart` animates horizontal bars from zero. Values must be finite and nonnegative. A shared `max` fixes the scale across comparisons and must cover every value.
- Position and size each host in CSS. Theme the widgets using `--mm-ui-panel`, `--mm-ui-ink`, `--mm-ui-accent`, `--mm-ui-selected`, `--mm-ui-dim`, `--mm-ui-pointer`, `--mm-ui-ripple`, `--mm-ui-track` and `--mm-ui-mono`. Review both formats. The sample product, copy and numbers are illustrative.

## Find the frames worth inspecting

```sh
motion-mania scout --project ./checks --format all
motion-mania scout --project ./checks --selector '#cursor, #menu'
motion-mania review --project ./checks --draft --scout
```

Scout seeks the registered timeline once per output frame at the requested size. A CSS selector takes precedence. Otherwise mark key elements with `data-scout="Pointer"`. Without marks the scan uses leaf elements and media, skips full-frame backgrounds and honors `data-scout-ignore` on subtrees. Automatic selection takes the first 128 candidates and warns if truncated. Narrow a larger explicit selection.

- **Fastest** measures the largest displacement of a bounding-box corner between consecutive visible frames. Translation and scaling both register. A gap in visibility breaks the measurement.
- **Tightest** measures the smallest nonnegative clearance to the left, top, right or bottom edge. **Overflow** ranks partially visible subjects by how far they cross an edge. Fully off-screen objects are excluded.
- `report.json` includes per-subject extrema, frame indices, timestamps and boxes. `scout.png` shows up to two fastest and two tightest DOM findings and the largest overflow. Each row centers one annotated frame between its neighbors, leaving a blank cell at a film boundary. The original PNGs stay clean.
- `review --scout` adds the same evidence alongside the overview, transition strips and critique. With native Bloodshot measurements the sheet can also include two source findings, labeled separately.

The scan measures DOM geometry on the authored GSAP timeline. Masks, overlap, canvas drawing, video pixels and separate runtime timelines need rendered inspection. Mark a moving child instead of its fixed outer wrapper. A fast move or an edge crossing may be deliberate. Check the adjacent frames, follow up with `proof`, and keep the normal `verify` and playback passes.

## Optional Bloodshot plates

A plate is a rendered clip under the live HTML layers. The normal build, review and export work from project files alone. Keep the editable Blood source separately.

**With a local movie**, import an MP4, MOV, MKV or WebM. This leaves the original untouched.

```sh
motion-mania bloodshot import ./cup.mov --project ./checks --name cup --at @contact
```

FFmpeg converts the first video stream to silent constant-rate H.264/yuv420p at project fps and pads odd dimensions. This is an opaque SDR workflow. Plan separately for alpha, HDR or original sound.

**With a native film**, choose a trusted [Bloodshot source checkout](https://github.com/anomalyco/bloodshot) and follow its [setup instructions](https://github.com/anomalyco/bloodshot/blob/3942ce1aaeccad78dc9d7179ea95bd63806da70e/docs/setup.md). This adapter invokes that checkout's executable `scripts/bloodshot` with its working directory set to the checkout. Use the POSIX source launcher to compile films. The standalone application runs the viewer. Motion Mania never installs the native toolchain.

```sh
export BLOODSHOT_ROOT=/absolute/path/to/bloodshot
motion-mania bloodshot render celadon --project ./checks --format all \
  --name ceramic --set glaze=0.18 --set key_width=3.6 --scout --at @contact
```

- `--root DIR` overrides `BLOODSHOT_ROOT`. Use a film short name. `--set NAME=VALUE` is repeatable. `--from-frame 5 --frames 12` renders source frames 5 through 16. `--at` places the resulting clip on the film clock.
- Each layout runs native verification, optional native scouting, then silent rendering with the FFmpeg backend. `--scout` requires the Blood film to declare `Stage.subject` marks. Omit it for unmarked films. The adapter checks dimensions, format, rate and decoded frame count before publishing the set. Existing names and provenance are protected.
- Insert the returned `clip` HTML in `src/index.html` inside the composition root, before foreground elements. The CLI leaves creative layer order to the author. Confirm the track index, crop and duration. For multiple formats `__FORMAT__` selects the matching MP4. One imported or rendered clip uses a literal path for all layouts. Duration is capped by the shortest selected clip and the remaining film at insertion time. Check it again after retiming.
- `assets/manifest.json` records hashes, media facts, render parameters, the Git revision when available and any native scout report. Record source rights and attribution separately. Use another `--name` for new takes.
- On later `scout` and `review --scout` passes, standard local video tags under `assets/bloodshot/` reuse saved projections without running Bloodshot. The fastest projected center and closest margin are measured in **source pixels**, before CSS scaling and cropping. Picks are mapped from the source frame range through the clip's start and media trim. A changed hash, fps, looping or retiming disables reuse. Inspect the final crop in every layout.

Tested on Linux with Bloodshot revision `3942ce1aaeccad78dc9d7179ea95bd63806da70e`. Pin a known working revision for repeatable builds. In a Motion Mania source checkout, `examples/ceramic` includes the rendered clip, its subject data and a local UI timeline.
