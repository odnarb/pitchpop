import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};
const port = Number(process.env.PORT || 5173);
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    const name = path === '/' ? '/index.html' : path;
    if (!['GET', 'HEAD'].includes(req.method) ||
        !/^\/(?:index\.html|(?:src|assets)\/[a-z0-9-]+\.[a-z0-9]+)$/i.test(name) ||
        !types[extname(name)]) throw new Error('Not found');
    const bytes = await readFile(new URL('.' + name, import.meta.url));
    res.writeHead(200, {
      'Content-Type': types[extname(name)], 'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff', 'Permissions-Policy': 'microphone=(self), camera=()',
    });
    res.end(bytes);
  } catch {
    res.writeHead(404).end('Not found');
  }
});
server.listen(port, '127.0.0.1', () => console.log('PitchPop is ready at http://127.0.0.1:' + port));
