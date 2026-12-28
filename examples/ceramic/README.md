# Celadon

A five-second catalog study. A click on **Rim** moves the selection, plays a short click and starts a camera move around the cup. The camera clip was rendered with Bloodshot. The controls, type, timing, sound and final exports belong to Motion Mania.

## Run it

From the Motion Mania repository root, install the npm dependencies and check the browser with `node src/cli.js doctor`. This example includes the camera clip, both still poses and native subject measurements. It runs without Bloodshot.

```sh
node src/cli.js plan --project examples/ceramic
node src/cli.js proof --project examples/ceramic --format all --at @turn
node src/cli.js scout --project examples/ceramic --format all
node src/cli.js verify --project examples/ceramic --format all
node src/cli.js review --project examples/ceramic --format all --draft --scout
node src/cli.js render --project examples/ceramic --format all --quality delivery
node src/cli.js audio --project examples/ceramic --format all --master
node src/cli.js picture --project examples/ceramic --format all
```

Both layouts are 1080p at 30 fps. [The storyboard](storyboard.json) puts `turn` at beat 3, frame 45. [The HTML](src/index.html) starts the video on `@turn`, [the UI](src/scene.js) uses that event for the pointer and switch, and [the cue sheet](cues.json) places the click's peak there. The image under the clip changes during the camera move so it can hold the last pose without another encode.

The rim's fastest projected motion occurs on source frame 23, film frame 68. The `rise` event uses that 23-frame offset to put the air effect's peak on the same frame. The tightest source framing occurs on source frame 46, film frame 91. The final image uses `object-fit: cover`. Inspect the actual crop on both scout sheets.

## Recreate the camera move

The [source film](https://github.com/anomalyco/bloodshot/blob/3942ce1aaeccad78dc9d7179ea95bd63806da70e/src/examples/flagship/celadon.blood) is Anomaly's Celadon, rendered on Linux at revision `3942ce1aaeccad78dc9d7179ea95bd63806da70e` with 32 samples per pixel. The [asset manifest](assets/manifest.json) records the original invocation settings, clip dimensions, frame count, hash and projected subject data. The [MIT notice](assets/bloodshot/LICENSE.txt) travels with the plate and stills.

To generate a new take, follow the [upstream setup guide](https://github.com/anomalyco/bloodshot/blob/3942ce1aaeccad78dc9d7179ea95bd63806da70e/docs/setup.md) for a trusted source checkout. Use a new name to keep the existing plate and its provenance intact.

```sh
BLOODSHOT_SPP=32 node src/cli.js bloodshot render celadon \
  --root /path/to/bloodshot --project examples/ceramic --format landscape \
  --name new-rim --scout --at @turn --set glaze=0.18 --set key_width=3.6
```

To use a different take, point `#cup` at the new file, update the two stills from its first and last frames, check the duration, and record the new origins and rights. The [production guide](../../skills/motion-mania/references/production.md) also covers importing a finished clip from another machine.

## Review notes

The first proof showed a pointer crossing the title. Anchoring it to the switch kept the tip beside the label throughout the press. An independent viewer initially read the vessel as a bowl. After the header changed to “Cup design”, a fresh viewer identified the Celadon cup and the benefit of inspecting its interior. Portrait places the title above the cup and the control below it. The selection has a dark green fill and a mint underline so the labels stay light as the fill crosses them.

Both layouts passed the three forward/reverse seek comparisons. The first and last poses held through the still-to-video handoffs, with a small tonal difference visible on close inspection. The five-second exports measured −23.3 LUFS integrated and −7.8 dBTP after mastering. The quiet final two seconds leave time to inspect the glaze. Review covered decoded frames, phone previews and sound measurements. Real-time playback and listening remain outstanding.
