# Changelog

## 0.7.0

- Add `scout` and `review --scout` to find the fastest visible motion, tightest framing and overflow, with annotated neighboring frames.
- Add `init --template ui` and `ui` for seekable typing, terminal, menu, cursor and bar chart animations.
- Share frame-aligned storyboard events across GSAP, clip starts, sound effects, proofs and review times. The `__CUES__` placeholder rebuilds a seeded stem on each build.
- Add optional `bloodshot render` and `bloodshot import` for silent video plates with source details, hashes and verified media. The Celadon example includes a rendered plate and native subject measurements.
- Report the installed HyperFrames version (0.10.46) and its Node.js minimum (22.19.0). Older `hyperframes@0.9.102` project declarations still load.
- Add `motion-fx.js`: seekable image transitions (`front`, `bands`, `split`, `coarse`), ink transfer, focus arrivals and motion blur. New films include it; `effects` adds it to existing ones. The transitions are adapted from Cinetic Studio (MIT).
- Add `proof` and the storyboard field `hardest`: a short moving test of the riskiest transition. `plan` and `render` warn when it is missing.
- The starter now exports 1080p at 60 fps with motion blur. Existing films keep their settings.
- Long renders are no longer stopped after ten minutes; the limit grows with the frame count.
- New example: Two sunsets, a 20-second explainer built on NASA photographs.

## 0.6.0

- Upgrade the pinned HyperFrames renderer to 0.9.102. `motion.json` must now declare `engine: "hyperframes@0.9.102"`; a project still pinned to 0.8.145 is rejected until its `engine` is updated.
- Clear eleven dependency advisories, including two high-severity ones: hono 4.13.23 and @hono/node-server 2.1.11 through the renderer upgrade, zod 4.6.7 through puppeteer-core 25.19.0, and source-map-js 1.2.4.
- Update gsap to 3.15.1.

## 0.5.1

- `media search` retries a multi-word Openverse query word by word when no item matches every word, ranking items that match more words first.
- `media credits --all` includes credit-optional imports such as CC0 and Pexels media; each credit reports whether attribution is `required`.

## 0.5.0

- Add persistent user API keys with hidden stdin entry, optional validation, masked listing, private atomic storage, and environment overrides for Pexels video.
- Add `media search`, `media fetch`, and `media credits` for Openverse audio/images and optional Pexels video, with commercial/modification licence filtering, atomic imports, hashes, provenance and attribution.
- Warn in `plan` about NonCommercial, NoDerivatives, required credits, and ShareAlike obligations; identify Freesound imports as MP3 previews.

## 0.4.0

- Upgrade the pinned HyperFrames renderer to 0.8.145, including compatible lint, checks, caption import, and seek capture.
- Add source `lint`, local waivers, storyboard motion assertions, reading floors, grouped copy provenance, beat-grid advice, and measured narration timing. `verify` gates settled inspection frames and retains transition geometry as advice.
- Add seeded `sound` cues, `beats` analysis, adaptive silence measurement, and two-pass `audio --master` with video stream copy.
- Add picture pop/flash and opening-state detection, empty-gap advice, optional loop-seam checks, grouped portrait safe-area evidence, and delivery preflight with validated SDR metadata/faststart repair.
- Add reference-video review comparisons, URL brand capture proposals, and variant renders with labelled comparison sheets.
- Integrate the production workflow into the skill; add motion starting values, GSAP plugin recipes, sound guidance, Claude Code plugin manifests, and a planted-defect regression fixture.
- Fix clipped example entrances and portrait copy placement; reduce repeated structural and provenance advice without hiding raw evidence.

## 0.3.0

- `picture` command: finds frozen stretches (block-based frame difference, so slow pushes and small moving details count as motion) and near-black frames, with per-shot held time and an activity chart marked with shots. `review --draft` includes the same analysis.
- Storyboard `hold` field marks intended held frames so they are not flagged.
- Each `critique.md` links the most recent earlier review of the same format that recorded findings, and copies its prioritized revisions for FIXED / PARTLY / STILL PRESENT verification.
- `audio` warns when the loudness range is below 1.5 LU.
- The starter score has an arrangement that follows its storyboard (a sparse hook, a build, the full groove, and a resolving chord), giving it about 3 LU of loudness range instead of a flat loop.
- The launch-v2 and Lull example storyboards mark their intended reading holds.
- New example: The loop, a narrated film about Motion Mania built with every feature, including three rounds of fresh-critic review.
- New skill reference for independent review, with critic prompts. Creative direction adds transition mechanisms, common defects, sound-effect guidance, and loudness targets for calm films.

## 0.2.0

- `audio` command: EBU R128 integrated loudness and true peak against a target (default -14 LUFS, -1 dBTP; `loudness` in `motion.json`), plus silences, per-shot levels, energy rises near cuts, abrupt-ending detection, and a waveform image marked with shots. `review --draft` includes the same analysis.
- `captions` command: import whisper.cpp/OpenAI-style JSON, word arrays, SRT, or VTT through the pinned backend; builds add word-highlighted caption clips from `captions.json`.
- Storyboard `narration` field: pace, spoken-fragment, and unsourced-figure warnings, and a per-shot comparison of heard words with the script when captions exist.
- `plan` reports asset provenance gaps, including generator and license details for generated and external media.
- Starter score mixes to about -14 LUFS.
- New skill reference for narration and captions.
- Caption placement can no longer be overridden by project rules such as `#film > .clip { inset: 0 }`.
- New example: Lull, a narrated and captioned film for a fictional product.

## 0.1.0

First public release.

- Portable CLI for initialization, storyboard planning, frame capture, review bundles, technical verification, and MP4 export.
- HyperFrames 0.8.81 backend with GSAP timelines, local fonts, and original starter audio.
- Agent skill covering creative direction, authoring, and visual review; explicit skill installation command.
- Browser setup command and npx-compatible npm package.
- Automatic storyboard keyframes and transition strips, phone-size sheets, and shot-specific critique notes.
- Two Motion Mania production examples in the repository.
- Unit, cross-repository render, and packed-package smoke tests.
