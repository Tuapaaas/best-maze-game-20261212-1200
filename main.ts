// Lantern Labyrinth — hand-in program for the make.fun "best maze game" bounty.
//
// The playable game lives beside this file as plain static files under game/
// (open game/index.html in a desktop browser; it runs fully offline with no
// build step and no network requests). This program's only job is delivery:
// it copies game/ and screenshots/ into the output directory and writes
// dossier.json there, the summary the judge reads, using the vendored
// make.fun library in vendor/makefun-game.ts.
//
// Run it the way the grader does, or locally with an output stand-in:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Serve the game itself for a playtest with:  node serve.ts
//
// Node 22+, standard library only. Output is deterministic: the same entry
// directory always produces byte-identical copies and dossier.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

/** Directory this file lives in — the entry root holding game/ and screenshots/. */
const entryRoot = fileURLToPath(new URL('.', import.meta.url));

/** Where the hand-in goes: /output in the grader, $MAKEFUN_OUTPUT_DIR locally. */
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/**
 * The scorer's caps for this bounty. Only text_max_bytes shapes the dossier's
 * bytes; the rest make the library refuse an entry the scorer would refuse
 * (too many or too-large screenshots, too many or too-large game files, or
 * an over-long path under game/).
 */
const scorerCaps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** Copy one entry subdirectory into the output, if it exists. */
function copyIntoOutput(name: string): void {
  const source = join(entryRoot, name);
  if (existsSync(source)) {
    // force + recursive: re-running over a previous hand-in refreshes the
    // copies in place, which keeps repeat runs byte-identical.
    cpSync(source, join(outputDir, name), { recursive: true, force: true });
  }
}

/** The screenshots this entry ships, in cover-first order (see shots.json). */
const screenshotNames = ['1-play.jpg', '2-map.jpg', '3-start.jpg', '4-end.jpg'];

/**
 * Hand the entry in: stage game/ and screenshots/ in the output directory
 * (creating it, never deleting it — the grader mounts it), then write the
 * dossier. A dossier refusal is reported on stderr with a failing exit code
 * so a local run shows exactly which cap was crossed before submitting.
 */
function handInEntry(): void {
  mkdirSync(outputDir, { recursive: true });
  for (const name of screenshotNames) {
    if (!existsSync(join(entryRoot, 'screenshots', name))) {
      console.error(`missing screenshot: screenshots/${name}`);
      process.exitCode = 1;
    }
  }
  copyIntoOutput('game');
  mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
  copyIntoOutput('screenshots');

  try {
    const dossier = buildDossier(outputDir, scorerCaps);
    writeFileSync(join(outputDir, 'dossier.json'), dossier);
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    console.error(`dossier refused: ${err.message}`);
    process.exitCode = 1;
  }
}

handInEntry();
