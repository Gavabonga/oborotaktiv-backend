const http = require('http');
const fs = require('fs');
const path = require('path');

const siteRoot = path.resolve(__dirname, '../site');
const backendPort = Number(process.env.BACKEND_PORT || 8001);
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
};

function proxyApi(req, res) {
  const options = {
    hostname: '127.0.0.1', port: backendPort, path: req.url,
    method: req.method, headers: { ...req.headers, host: `127.0.0.1:${backendPort}` },
  };
  const upstream = http.request(options, upstreamRes => {
    res.writeHead(upstreamRes.statusCode || 502, upstreamRes.headers);
    upstreamRes.pipe(res);
  });
  upstream.on('error', error => {
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Backend unavailable', message: error.message }));
  });
  req.pipe(upstream);
}

const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://preview.local').pathname);
  if (pathname === '/api' || pathname.startsWith('/api/')) return proxyApi(req, res);
  if (pathname === '/config.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end("window.OBOROTAKTIV_CONFIG = { apiUrl: '/api' };\n");
    return;
  }
  const publicFile = path.join(siteRoot, pathname === '/' ? 'index.html' : pathname);
  const isInsideSite = publicFile.startsWith(siteRoot + path.sep) && fs.existsSync(publicFile) && fs.statSync(publicFile).isFile();
  const file = isInsideSite ? publicFile : path.join(siteRoot, 'index.html');
  fs.readFile(file, (error, data) => {
    if (error) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});
server.listen(8000, '0.0.0.0', () => console.log('Preview proxy: http://0.0.0.0:8000, API upstream: 8001'));
