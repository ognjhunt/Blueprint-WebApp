// Minimal static file server. Usage: node tools/serve.mjs <root> <port>
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
/** dist/ of this checkout, wherever the tools are run from. */
export const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
const root = path.resolve(process.argv[2] || DIST);
const port = Number(process.argv[3] || 8765);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.hdr': 'application/octet-stream', '.glb': 'model/gltf-binary',
  '.mp4': 'video/mp4', '.css': 'text/css', '.dae': 'model/vnd.collada+xml', '.md': 'text/plain', '.webp': 'image/webp', '.ktx2': 'image/ktx2' };
// mounts: optional { '/prefix/': '/abs/dir' } served beside the root.
export function start(r = root, p = port, mounts = {}) {
  r = path.resolve(r);
  const srv = http.createServer((req, res) => {
    let u = decodeURIComponent(req.url.split('?')[0]);
    if (u.endsWith('/')) u += 'index.html';
    let base = r;
    for (const [pre, dir] of Object.entries(mounts)) if (u.startsWith(pre)) { base = path.resolve(dir); u = u.slice(pre.length - 1); break; }
    const f = path.join(base, u);
    if (!f.startsWith(base)) { res.writeHead(403); return res.end(); }
    fs.readFile(f, (err, data) => {
      if (err) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(data);
    });
  });
  return new Promise((ok) => srv.listen(p, '127.0.0.1', () => ok(srv)));
}
if (import.meta.url === `file://${process.argv[1]}`) start().then(() => console.log(`serving ${root} on http://127.0.0.1:${port}`));
