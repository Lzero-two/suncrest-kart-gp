// Zero-dependency static dev server for Suncrest Kart GP (Node 22).
// Serves game/ locally at http://127.0.0.1:8080 (or --port <n>).

import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const STATIC_ROOT = resolve(fileURLToPath(new URL('./game', import.meta.url)));

const MIME_BY_EXT: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.wav': 'audio/wav',
};

function readPortArg(argv: string[]): number {
  const flagIdx = argv.indexOf('--port');
  if (flagIdx === -1) return 8080;
  const parsed = Number(argv[flagIdx + 1]);
  return Number.isInteger(parsed) && parsed > 0 && parsed < 65536 ? parsed : 8080;
}

const listenPort = readPortArg(process.argv.slice(2));

const httpServer = createServer((req, res) => {
  const parsedUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
  let reqPath: string;
  try {
    reqPath = decodeURIComponent(parsedUrl.pathname);
  } catch {
    res.writeHead(400).end('Bad Request');
    return;
  }
  if (reqPath.endsWith('/')) {
    reqPath += 'index.html';
  }
  const targetFile = resolve(join(STATIC_ROOT, normalize(reqPath)));
  if (targetFile !== STATIC_ROOT && !targetFile.startsWith(STATIC_ROOT + sep)) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  let sizeBytes = 0;
  try {
    const stat = statSync(targetFile);
    if (!stat.isFile()) {
      res.writeHead(404).end('Not Found');
      return;
    }
    sizeBytes = stat.size;
  } catch {
    res.writeHead(404).end('Not Found');
    return;
  }
  const contentType = MIME_BY_EXT[extname(targetFile).toLowerCase()] ?? 'application/octet-stream';
  res.writeHead(200, {
    'content-type': contentType,
    'content-length': sizeBytes,
    'cache-control': 'no-store',
  });
  createReadStream(targetFile).pipe(res);
});

httpServer.listen(listenPort, '127.0.0.1', () => {
  console.log(`Suncrest Kart GP dev server ready at http://127.0.0.1:${listenPort}`);
});
