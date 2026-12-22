// Deterministic submission packager for Suncrest Kart GP (Node 22, zero deps).
// Mirrors game/ and screenshots/ into MAKEFUN_OUTPUT_DIR (or /output) and writes
// dossier.json through the unmodified kit module at vendor/makefun-game.ts.

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DossierError,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const ROOT_DIR = fileURLToPath(new URL('.', import.meta.url));
const TARGET_OUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const SUBMISSION_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function mirrorTree(srcPath: string, dstPath: string): void {
  if (existsSync(dstPath)) {
    rmSync(dstPath, { recursive: true, force: true });
  }
  mkdirSync(dstPath, { recursive: true });
  cpSync(srcPath, dstPath, { recursive: true });
}

function measureDirectory(baseDir: string): { count: number; totalBytes: number } {
  let count = 0;
  let totalBytes = 0;
  const stack = [baseDir];
  while (stack.length > 0) {
    const dir = stack.pop()!;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      const info = lstatSync(full);
      count += 1;
      if (info.isDirectory()) {
        stack.push(full);
      } else if (info.isFile()) {
        totalBytes += info.size;
      }
    }
  }
  return { count, totalBytes };
}

function buildSubmissionOutput(): void {
  const srcGame = join(ROOT_DIR, 'game');
  const srcShots = join(ROOT_DIR, 'screenshots');

  mkdirSync(TARGET_OUT, { recursive: true });
  mirrorTree(srcGame, join(TARGET_OUT, 'game'));
  if (existsSync(srcShots)) {
    mirrorTree(srcShots, join(TARGET_OUT, 'screenshots'));
  } else {
    mkdirSync(join(TARGET_OUT, 'screenshots'), { recursive: true });
  }

  try {
    const payload = buildDossier(TARGET_OUT, SUBMISSION_CAPS);
    writeFileSync(join(TARGET_OUT, 'dossier.json'), payload);
  } catch (err) {
    if (err instanceof DossierError) {
      const stats = existsSync(join(TARGET_OUT, 'game'))
        ? measureDirectory(join(TARGET_OUT, 'game'))
        : { count: 0, totalBytes: 0 };
      console.error(
        `Suncrest Kart GP dossier error: ${err.message} ` +
        `(game entries=${stats.count}, bytes=${stats.totalBytes})`,
      );
      process.exitCode = 1;
      return;
    }
    throw err;
  }
}

buildSubmissionOutput();
