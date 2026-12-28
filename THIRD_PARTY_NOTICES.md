# Third-party notices

Motion Mania's own code, documentation, templates, and original demo artwork/music are MIT licensed. Third-party components retain their own terms; the MIT license does not relicense them.

- **HyperFrames 0.10.46** — Apache-2.0. Installed as an npm dependency. [Source and license](https://github.com/heygen-com/hyperframes).
- **Puppeteer Core 25.19.0** — Apache-2.0. Scout uses it with the browser selected by HyperFrames. [Source and license](https://github.com/puppeteer/puppeteer).
- **Hono 4.13.23 and @hono/node-server 2.1.11** — MIT. Scout resolves local assets through an in-process handler. [Hono](https://github.com/honojs/hono) and [Node adapter](https://github.com/honojs/node-server).
- **GSAP 3.15.1** — GSAP Standard License. Installed as a dependency and copied into generated projects for local rendering. Original copyright/license headers are preserved. [License and AI-generated-code FAQ](https://gsap.com/community/standard-license/). Review its restrictions when building downstream visual animation editors.
- **Bloodshot** — MIT, copyright (c) 2026 Anomaly. The repository's Celadon plate and stills were rendered from [the Celadon example](https://github.com/anomalyco/bloodshot/blob/3942ce1aaeccad78dc9d7179ea95bd63806da70e/src/examples/flagship/celadon.blood). The notice travels with those assets in `examples/ceramic/assets/bloodshot/LICENSE.txt`. The optional native renderer and its toolchain are supplied separately by the user.
- **Cinetic Studio** — MIT, copyright (c) 2026 Leonxlnx. `templates/fx/motion-fx.js` adapts its transition and ink-transfer methods for the browser. The full notice is in that file's header and travels with each film. [Source](https://github.com/Leonxlnx/cinetic).
- **Sharp** — Apache-2.0. Its native components have additional licenses distributed with the dependency. [Source](https://github.com/lovell/sharp).
- **Liberation Sans** — SIL Open Font License 1.1. Bundled in the starter and Motion Mania examples; the full notice is adjacent to the font files in `assets/fonts/OFL.txt`.

FFmpeg and Chrome/Chromium are external runtime requirements, not redistributed in the npm tarball. The explicit `browser` command delegates a browser download to HyperFrames. Other transitive dependency notices accompany their packages.

Product names and third-party marks remain the property of their respective owners. Motion Mania is an independent project, not an official HyperFrames or GSAP product.
