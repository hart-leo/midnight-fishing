// Midnight Fishing — hand-in program (Node 22+, standard library only).
//
// The playable game is the static site under game/ (index.html + game.js,
// zero libraries, zero network requests). Running this file assembles the
// submission: game/ and screenshots/ are copied into the output directory
// (MAKEFUN_OUTPUT_DIR, defaulting to /output for the grader) and the
// vendored make.fun library writes dossier.json describing them.
//
// Try it locally:
//   MAKEFUN_OUTPUT_DIR=/tmp/fishing-out node main.ts
// Or just open game/index.html in a desktop browser and fish.

import {
  cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Submission caps from the bounty: a 160 KiB dossier text budget, at most
// four screenshots of 256 KiB apiece, and a generous ceiling on game/.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** Every file under dir, as paths relative to dir (depth-first). */
function listFiles(dir: string, prefix = ''): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) found.push(...listFiles(join(dir, entry.name), rel));
    else if (entry.isFile()) found.push(rel);
    else found.push(`${rel} (not a plain file)`);
  }
  return found;
}

/** Plain-language list of everything that would make the dossier refuse. */
function preflight(dir: string): string[] {
  const problems: string[] = [];
  const gameDir = join(dir, 'game');
  if (!existsSync(join(gameDir, 'index.html'))) {
    problems.push('game/index.html is missing — the game needs an entry page');
  }
  if (existsSync(gameDir)) {
    const files = listFiles(gameDir);
    if (files.length > (caps.game_max_files ?? Infinity)) {
      problems.push(`game/ holds ${files.length} files, over the ${caps.game_max_files} cap`);
    }
    let bytes = 0;
    for (const rel of files) {
      if (Buffer.byteLength(rel) > (caps.game_path_max_bytes ?? 1000)) {
        problems.push(`game/${rel} — path longer than ${caps.game_path_max_bytes} bytes`);
      }
      const full = join(gameDir, rel);
      if (existsSync(full) && statSync(full).isFile()) bytes += statSync(full).size;
    }
    if (bytes > (caps.game_max_bytes ?? Infinity)) {
      problems.push(`game/ totals ${bytes} bytes, over the ${caps.game_max_bytes} cap`);
    }
  }
  const shotsDir = join(dir, 'screenshots');
  const shots = existsSync(shotsDir)
    ? readdirSync(shotsDir).filter((name) => !name.startsWith('.')).sort()
    : [];
  if (shots.length === 0) {
    problems.push('screenshots/ is empty — the first image by name becomes the cover');
  }
  if (shots.length > (caps.screenshots?.max ?? 4)) {
    problems.push(`screenshots/ holds ${shots.length} images, over the ${caps.screenshots?.max} cap`);
  }
  for (const name of shots) {
    const size = statSync(join(shotsDir, name)).size;
    if (size > (caps.screenshots?.max_bytes ?? 262144)) {
      problems.push(`screenshots/${name} is ${size} bytes, over the ${caps.screenshots?.max_bytes} cap`);
    }
  }
  return problems;
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

const problems = preflight(out);
if (problems.length > 0) {
  console.error('main.ts: submission is not ready yet:');
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exitCode = 1;
} else {
  try {
    writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
    const gameFiles = listFiles(join(out, 'game'));
    const shotCount = readdirSync(join(out, 'screenshots')).length;
    console.log(
      `Midnight Fishing packed: ${gameFiles.length} game file(s) ` +
      `(${gameFiles.join(', ')}), ${shotCount} screenshot(s), ` +
      `dossier.json written to ${join(out, 'dossier.json')}`,
    );
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    console.error(`main.ts: dossier refused: ${err.message}`);
    process.exitCode = 1;
  }
}
