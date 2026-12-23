// DRIFTLINE GP — entry program for the make.fun kart racer bounty.
// Author: lolsjjj.
//
// Everything playable sits in game/ next to this file: one HTML page
// plus plain ES modules, offline in a desktop browser, nothing fetched.
// This program only delivers it — copy game/ and screenshots/ into the
// output directory, then write dossier.json with buildDossier from the
// vendored make.fun library so the judge gets the four screenshots and
// a source outline in one package.
//
// The entry in one breath: hold every drift to charge the boost that
// steals first place, across 8 tracks, 12 rivals, 10 items, 3 modes
// and 2 cups — with living weather, a broadcast booth, pit-wall
// telemetry, a season-long rivalry story (marked nemesis, statement
// boosts, podium headlines), tyre compounds and a pit-stop timing
// game, and a highlight replay with photo mode. The cover frame shows
// the lot at once: chequered line, item boxes, rivals, weather badge,
// purple sectors, rivalry ribbon, tyre panel, booth ticker, full HUD.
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

// Caps the scorer enforces: at most four screenshots of 256 KiB each, a
// bounded game/ tree, and 160 KiB of dossier text for the outline.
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
