// Plain HTTP side of the game server: health check, /config.js and the built client.
// (Socket.IO handles /socket.io/ itself before these handlers run.)
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2',
};

export interface HttpOptions {
  staticDir?: string;
  socketUrl?: string;
}

export function createHttpHandler(opts: HttpOptions) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://local').pathname);
    if (path === '/healthz') {
      res.writeHead(200, { 'content-type': 'text/plain' }).end('ok');
      return;
    }
    if (path === '/config.js') {
      // Lets one built client work on any domain: the page learns the socket address at load time.
      const body = opts.socketUrl ? `window.QUIZ_SOCKET_URL = ${JSON.stringify(opts.socketUrl)};\n` : '';
      res.writeHead(200, { 'content-type': TYPES['.js']!, 'cache-control': 'no-cache' }).end(body);
      return;
    }
    if (!opts.staticDir || (req.method !== 'GET' && req.method !== 'HEAD')) {
      res.writeHead(404).end();
      return;
    }
    const root = normalize(opts.staticDir + sep);
    const file = normalize(join(root, path));
    if (!file.startsWith(root)) {
      res.writeHead(404).end();
      return;
    }
    // App routes (no extension) get index.html; missing assets are a real 404.
    const target = extname(file) ? file : join(root, 'index.html');
    try {
      const body = await readFile(target);
      const hashed = target.includes(`${sep}assets${sep}`); // Vite fingerprints these
      res.writeHead(200, {
        'content-type': TYPES[extname(target)] ?? 'application/octet-stream',
        'cache-control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
      }).end(req.method === 'HEAD' ? undefined : body);
    } catch {
      res.writeHead(404).end();
    }
  };
}
