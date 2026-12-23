// DRIFTLINE GP — entry program for the make.fun kart racer bounty.
// Author: lolsjjj.
//
// The game itself is the game/ folder beside this file: plain static files a
// desktop browser loads offline (game/index.html plus its ES modules, no
// library, no network request). This program hands it in — it copies game/
// and screenshots/ into the output directory and writes dossier.json there
// with buildDossier from the vendored make.fun library, so the judge reads
// the four screenshots and an outline of the source.
//
// DRIFTLINE GP in one line: hold every drift to charge the boost that steals
// first place — 8 tracks, 12 rivals, 10 items, 3 modes, 2 cups, living
// weather over every circuit, a broadcast booth calling the race, and
// pit-wall telemetry grading every drive. The cover screenshot catches all
// of it in one frame: finish line, item boxes, rivals, weather badge,
// sector telemetry and the booth ticker under a full HUD.
//
// Local run (Node 22, standard library only):
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's caps: four screenshots of at most 256 KiB each, a bounded
// game/ tree, and 160 KiB of dossier text for the judge's outline.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`DRIFTLINE GP: dossier.json (${dossier.length} bytes) written to ${out}`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error('main.ts: no dossier.json written:', err.message);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
