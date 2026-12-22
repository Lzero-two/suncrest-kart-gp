// Entrypoint for Suncrest Kart GP (Node 22, standard library only).
// Copies game/ and screenshots/ into the output directory and builds dossier.json
// deterministically via the unmodified vendor/makefun-game.ts module.

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DossierError,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const WORKSPACE_ROOT = fileURLToPath(new URL('.', import.meta.url));
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const GATE_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyDirectoryClean(sourceDir: string, targetDir: string): void {
  if (existsSync(targetDir)) {
    rmSync(targetDir, { recursive: true, force: true });
  }
  mkdirSync(targetDir, { recursive: true });
  cpSync(sourceDir, targetDir, { recursive: true });
}

function summarizeTree(dir: string): { entries: number; bytes: number } {
  let entries = 0;
  let bytes = 0;
  const queue = [dir];
  while (queue.length > 0) {
    const current = queue.pop()!;
    for (const item of readdirSync(current, { withFileTypes: true })) {
      const fullPath = join(current, item.name);
      const stat = lstatSync(fullPath);
      entries += 1;
      if (stat.isDirectory()) {
        queue.push(fullPath);
      } else if (stat.isFile()) {
        bytes += stat.size;
      }
    }
  }
  return { entries, bytes };
}

function runSubmissionPackager(): void {
  const gameSource = join(WORKSPACE_ROOT, 'game');
  const shotsSource = join(WORKSPACE_ROOT, 'screenshots');

  mkdirSync(OUTPUT_DIR, { recursive: true });
  copyDirectoryClean(gameSource, join(OUTPUT_DIR, 'game'));
  if (existsSync(shotsSource)) {
    copyDirectoryClean(shotsSource, join(OUTPUT_DIR, 'screenshots'));
  } else {
    mkdirSync(join(OUTPUT_DIR, 'screenshots'), { recursive: true });
  }

  try {
    const dossierPayload = buildDossier(OUTPUT_DIR, GATE_CAPS);
    writeFileSync(join(OUTPUT_DIR, 'dossier.json'), dossierPayload);
  } catch (error) {
    if (error instanceof DossierError) {
      const gameSummary = existsSync(join(OUTPUT_DIR, 'game'))
        ? summarizeTree(join(OUTPUT_DIR, 'game'))
        : { entries: 0, bytes: 0 };
      console.error(
        `Suncrest Kart GP packager rejected output: ${error.message} ` +
        `(game entries=${gameSummary.entries}, bytes=${gameSummary.bytes})`,
      );
      process.exitCode = 1;
      return;
    }
    throw error;
  }
}

runSubmissionPackager();
