// 本地静态服务器：node serve.mjs [port]
// 必须用 HTTP 打开（file:// 下浏览器会拦掉纹理 / 音频请求）。
import http from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';

const root = resolve('.');
const port = Number(process.argv[2] || process.env.PORT || 8124);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.task': 'application/octet-stream',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webapp': 'application/json; charset=utf-8',
  '.appcache': 'text/cache-manifest; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ogg': 'audio/ogg',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.eot': 'application/vnd.ms-fontobject',
};

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  let p = decodeURIComponent(url.pathname);
  if (p === '/' || p === '') p = '/index.html';
  if (p.endsWith('/')) p += 'index.html';
  const abs = normalize(join(root, p));
  if (abs !== root && !abs.startsWith(root + sep)) {
    res.writeHead(403).end('forbidden');
    return;
  }
  let st;
  try { st = statSync(abs); } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('404 ' + p);
    return;
  }
  if (st.isDirectory()) {
    res.writeHead(302, { location: p.replace(/\/?$/, '/') }).end();
    return;
  }
  res.writeHead(200, {
    'content-type': TYPES[extname(abs).toLowerCase()] || 'application/octet-stream',
    'content-length': st.size,
    'cache-control': 'no-store',
  });
  createReadStream(abs).pipe(res);
}).listen(port, '127.0.0.1', () => {
  console.log(`VANTA → http://127.0.0.1:${port}/`);
});
