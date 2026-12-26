#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { hf } from './process.js';
import { parseArgs } from 'node:util';
import { plan } from './storyboard.js';
import { lint } from './lint.js';
import { initProject, installSkill, loadProject, selectFormats } from './project.js';
import { installEffects } from './effects.js';
import { captureFrame, doctor, parseTimes, prepare, proof, render, review, verify } from './operations.js';
import { audioReport } from './audio.js';
import { soundReport } from './sound.js';
import { beatsReport } from './beats.js';
import { pictureReport } from './picture.js';
import { captureBrand } from './brand-capture.js';
import { renderVariants } from './variants.js';
import { importCaptions } from './captions.js';
import { readStoryboard } from './storyboard.js';
import { searchMedia, fetchMedia, mediaCredits } from './media.js';
import { keysCommand } from './keys.js';

const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const help = `Motion Mania ${version} — HyperFrames production helpers

  motion-mania init <directory>                   Create the editable 15s starter
  motion-mania skill <directory>                 Install the agent skill without overwriting
  motion-mania browser                           Download/locate the pinned browser
  motion-mania doctor                            Check required local dependencies
  motion-mania plan                              Check storyboard timing and creative intent
  motion-mania lint                              Static source rules plus HyperFrames lint
  motion-mania frame --at 4.2                     Capture an exact timestamp
  motion-mania proof [--at 3] [--seconds 1.5]     Moving test of the hardest transition
  motion-mania effects                           Add the transitions and motion-blur library
  motion-mania review [--around 3,6.5] [--draft]   Contact sheets, strips, optional MP4
  motion-mania capture <url>                      Capture brand candidates; authorization required
  motion-mania media search <query> --type audio|image|video  Find licensed media
  motion-mania media fetch <id> --project <dir>    Import media with licence and attribution
  motion-mania media credits --project <dir>      Combined credits for recorded BY assets (--all: every asset)
  motion-mania keys set <provider> [--validate]    Store a key from stdin or a hidden prompt
  motion-mania keys list | remove <provider> | path  Inspect or remove user credentials
  motion-mania variants [--at 1]                  Render named variants and a labelled sheet
  motion-mania verify                            Backend checks + sampled seek stability
  motion-mania render [--quality looks]           Encode, preflight, and validate an MP4
  motion-mania audio [--input file] [--master]    Measure or master the delivered MP4
  motion-mania sound --input cues.json            Synthesize a seeded sound-effect stem
  motion-mania beats --input music.wav            Detect tempo, beat grid, and energy moments
  motion-mania picture [--input file]             Holds, near-black, pops/flashes, optional loop seam
  motion-mania captions --input words.json        Import a transcript as burned-in captions
  motion-mania prepare                           Build a directory for HyperFrames Studio

review --against <video> adds reference grammar evidence; --at selects comparison times.
Shared options: --project <directory> (default .), --format <name|all>, --json
Quality: draft | looks | delivery. init refuses nonempty directories.
verify accepts --caption-zone <fractional-band>; see the command reference.
audio and picture measure out/<format>.mp4 unless --input is given (default target -14 LUFS, -1 dBTP).
captions accepts .json/.srt/.vtt transcripts; --max-words <n> (default 5), --replace.
media search: --category music|sfx (audio), --limit 1..20 (default 10), --allow-restricted.
media fetch/credits require --project; fetch accepts --name and --allow-restricted.
keys supports pexels; PEXELS_API_KEY overrides the user credentials file.
Edit src/, assets/, and motion.json; generated work lives in .motion/, reviews/, out/.
No model API is invoked. review produces evidence, not a creative verdict.
`;

const proofTime = (value, duration) => {
  const times = parseTimes(value, duration);
  if (times.length > 1) throw new Error('proof accepts one timestamp');
  return times[0];
};

const raw = process.argv.slice(2);
const wantsJson = raw.includes('--json');
try {
  const { values, positionals } = parseArgs({ args: raw, allowPositionals: true, strict: true, options: {
    against: { type: 'string' }, 'caption-zone': { type: 'string' }, project: { type: 'string' }, format: { type: 'string' }, at: { type: 'string' }, around: { type: 'string' },
    type: { type: 'string' }, category: { type: 'string' }, limit: { type: 'string' }, name: { type: 'string' }, 'allow-restricted': { type: 'boolean' }, validate: { type: 'boolean' }, all: { type: 'boolean' },
    seconds: { type: 'string' }, master: { type: 'boolean' }, output: { type: 'string' }, quality: { type: 'string' }, draft: { type: 'boolean' }, input: { type: 'string' }, 'max-words': { type: 'string' }, replace: { type: 'boolean' }, json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' },
  } });
  const command = positionals[0];
  if (values.version) { process.stdout.write(wantsJson ? JSON.stringify({ version }) + '\n' : version + '\n'); }
  else if (values.help || !command) { process.stdout.write(help); }
  else {
    const allowed = { init: [], skill: [], browser: [], doctor: [], plan: ['project'], lint: ['project','format'], frame: ['project','format','at'], proof: ['project','format','at','seconds'], effects: ['project'], review: ['project','format','around','draft','against','at'], capture: ['project'], variants: ['project','format','quality','at'], verify: ['project','format','caption-zone'], render: ['project','format','quality'], prepare: ['project','format'], audio: ['project','format','input','master'], sound: ['project','input','output'], beats: ['project','input'], picture: ['project','format','input'], captions: ['project','input','max-words','replace'] };
    if (command === 'media') {
      const subcommands = { search: ['type', 'category', 'limit', 'allow-restricted'], fetch: ['project', 'type', 'name', 'allow-restricted'], credits: ['project', 'all'] };
      if (!subcommands[positionals[1]]) throw new Error('Usage: motion-mania media search <query> --type audio|image|video | fetch <id> --project DIR | credits --project DIR');
      allowed.media = subcommands[positionals[1]];
      if (positionals.length !== (positionals[1] === 'credits' ? 2 : 3)) throw new Error(`Unexpected or missing argument for media ${positionals[1]}`);
      if (['fetch', 'credits'].includes(positionals[1]) && !values.project) throw new Error(`media ${positionals[1]} requires --project DIR`);
    }
    if (command === 'keys') {
      const subcommands = { set: ['validate'], list: [], remove: [], path: [] };
      if (!Object.hasOwn(subcommands, positionals[1]) || positionals.length !== (['set', 'remove'].includes(positionals[1]) ? 3 : 2)) throw new Error('Usage: motion-mania keys set <provider> [--validate] | list | remove <provider> | path; supply keys only through stdin or the hidden prompt.');
      allowed.keys = subcommands[positionals[1]];
    }
    if (!allowed[command]) throw new Error(`Unknown command: ${command}`);
    for (const key of Object.keys(values)) if (!['json','help', ...allowed[command]].includes(key)) throw new Error(`--${key} is not supported by ${command}${command === 'media' ? ` ${positionals[1]}` : ''}`);
    if (!['media', 'keys'].includes(command) && positionals.length !== (['init', 'skill', 'capture'].includes(command) ? 2 : 1)) throw new Error(['init', 'skill', 'capture'].includes(command) ? `Usage: motion-mania ${command} <${command === 'capture' ? 'url' : 'directory'}>` : 'Unexpected positional argument');
    let result;
    if (command === 'init') result = await initProject(positionals[1]);
    else if (command === 'skill') result = await installSkill(positionals[1]);
    else if (command === 'keys') result = await keysCommand(positionals[1], positionals[2], { validate: values.validate });
    else if (command === 'media') {
      const options = { type: values.type, category: values.category, limit: values.limit, name: values.name, allowRestricted: values['allow-restricted'] };
      if (positionals[1] === 'search') result = await searchMedia(positionals[2], options);
      else {
        const project = await loadProject(values.project);
        result = positionals[1] === 'fetch' ? await fetchMedia(project, positionals[2], options) : await mediaCredits(project, { all: values.all });
      }
    }
    else if (command === 'browser') {
      await hf(['browser', 'ensure']);
      const browser = await hf(['browser', 'path'], { quiet: true });
      result = { ok: true, path: browser.stdout.trim() };
    }
    else if (command === 'doctor') result = await doctor();
    else {
      const project = await loadProject(values.project ?? '.');
      if (command === 'capture') {
        result = { command, project: project.root, ...await captureBrand(project, positionals[1]) };
      } else if (command === 'effects') {
        result = { command, project: project.root, ...await installEffects(project) };
      } else if (command === 'plan') {
        result = await plan(project);
      } else if (command === 'sound' || command === 'beats') {
        result = { command, project: project.root, ...await (command === 'sound' ? soundReport(project, values.input, values.output) : beatsReport(project, values.input)) };
      } else if (command === 'captions') {
        if (values.input === undefined) throw new Error('captions requires --input <transcript.json|.srt|.vtt>');
        const maxWords = values['max-words'] === undefined ? 5 : Number(values['max-words']);
        const storyboard = await readStoryboard(project, { optional: true });
        result = { command, project: project.root, ...await importCaptions(project, values.input, { maxWords, replace: values.replace, shots: storyboard?.shots }) };
      } else {
        const formats = selectFormats(project, values.format);
        if (['audio', 'picture'].includes(command) && values.input !== undefined && formats.length > 1) throw new Error('--input analyzes one file; choose a single --format for its label');
        if (command === 'review' && values.at !== undefined && values.against === undefined) throw new Error('review --at requires --against; use --around for transition strips');
        if (command === 'frame' && values.at === undefined) throw new Error('frame requires --at <seconds>');
        const at = command === 'frame' ? parseTimes(values.at, project.manifest.duration) : [];
        if (command === 'variants' && values.at !== undefined && parseTimes(values.at, project.manifest.duration).length !== 1) throw new Error('variants accepts one comparison timestamp');
        if (at.length > 1) throw new Error('frame accepts one timestamp; use review for multiple frames');
        const around = values.around === undefined ? undefined : parseTimes(values.around, project.manifest.duration);
        const results = [];
        for (const format of formats) {
          const handlers = {
            frame: () => captureFrame(project, format, at[0]),
            proof: () => proof(project, format, { at: values.at === undefined ? undefined : proofTime(values.at, project.manifest.duration), seconds: values.seconds === undefined ? undefined : Number(values.seconds) }),
            review: () => review(project, format, { around, draft: values.draft, against: values.against, referenceTimes: values.at === undefined ? undefined : parseTimes(values.at, project.manifest.duration) }),
            variants: () => renderVariants(project, format, values.quality, values.at === undefined ? undefined : parseTimes(values.at, project.manifest.duration)[0]),
            verify: () => verify(project, format, { captionZone: values['caption-zone'] }),
            lint: () => lint(project, format),
            render: () => render(project, format, values.quality),
            prepare: () => prepare(project, format),
            audio: () => audioReport(project, format, values.input, { master: values.master }),
            picture: () => pictureReport(project, format, values.input),
          };
          results.push(await handlers[command]());
        }
        result = { ok: results.every(r => r.ok), command, project: project.root, results };
      }
    }
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    if (!result.ok) process.exitCode = 1;
  }
} catch (error) {
  if (raw.includes('keys') && error.code?.startsWith('ERR_PARSE_ARGS')) error = new Error('Invalid keys arguments; use keys set <provider> [--validate], list, remove <provider>, or path. Supply the key through stdin or the hidden prompt.');
  const result = { ok: false, error: error.message };
  (wantsJson ? process.stdout : process.stderr).write(wantsJson ? JSON.stringify(result) + '\n' : `Motion Mania: ${error.message}\n`);
  process.exitCode = 1;
}
