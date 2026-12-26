# Production review

20 seconds, 60 fps, 1920×1080 and 1080×1920, music and no narration. Brief: brief.md. Shot intent: storyboard.json. Sources and licences: assets/manifest.json.

## How it was made

1. Chose three NASA photographs and one CC BY recording before writing any motion. The cuts sit on the recording's strongest onsets.
2. Measured where the Sun sits in each photograph. Every view is solved from that point, so the Sun holds its place while the picture around it changes.
3. Marked the Earth-to-Mars change as the hardest transition and ran `proof` on it before finishing the rest.

## Review findings and revisions

- `proof` showed one frame of Mars at 3.150s, before the transition began. A first texture upload had replaced the outgoing picture. Fixed in the library, with a test.
- `proof` also showed about 0.2s of stillness after the musical hit, because the spread eased in too slowly. It now moves at an even rate from the first frame.
- In the first vertical draft, the lower half (Mars) went blank from 14.2s to the end. Chrome dropped an opaque canvas that another canvas partly covered. The draft's contact sheet showed it, and `picture` reported near-black frames; `verify` passed, because both seek directions were blank in the same way. Fixed in the library, with a test.
- The Mars view stopped moving for its last 0.66s. A gentler ease keeps it drifting until the cut.
- Vertical text crossed the lower safe-area guide on two-line shots and was moved up.
- The first light dots were too faint to follow. They are larger and more saturated, and the beam now runs below the horizon.

## Technical results

- `verify`, both formats: passed, with matching forward and reverse seeks at three sampled times.
- `render`, both formats: 20s, 60 fps, correct dimensions, H.264 with AAC.
- `audio --master`, both exports: -16.0 LUFS integrated, -1.5 dBTP.
- `picture`, both exports: no flash candidates or blank ranges. The only hold is the intended one, from 16.9s. The dark-frame warning around 3s is the Earth photograph, which is mostly black.
- `plan` reports that "Why Mars" is 0.19s short of its reading guideline. It was kept so that both cuts stay on the music.
- Frames decoded from both MP4s at 12 sampled times were inspected.

## Accuracy

The dots illustrate the explanation. Their number, size and speed are not measurements. The photographs are cropped and reframed, not recoloured; a dark gradient sits under the text.

## Not inspected

Nobody has watched the film play or listened to it; frames were inspected and sound was measured. No independent critic reviewed it. The balance between the whooshes and the music needs a listen.
