#!/usr/bin/env node
/**
 * Himmel-Radar · Lokaler Entwicklungs- & Live-Relay-Server (Port 8793)
 * Liefert die Web-App aus und reicht /api/flights sowie /api/routes direkt an adsb.lol / adsb.fi weiter.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 8793;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url, `http://127.0.0.1:${PORT}`);

  // Local ADS-B relay
  if (reqUrl.pathname === '/api/flights' || reqUrl.pathname === '/flights') {
    const lat = Number(reqUrl.searchParams.get('lat'));
    const lon = Number(reqUrl.searchParams.get('lon'));
    const dist = Math.min(Math.max(Number(reqUrl.searchParams.get('dist')) || 35, 5), 150);

    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Ungültige Koordinaten' }));
      return;
    }

    const upstreams = [
      `https://api.adsb.lol/v2/lat/${lat.toFixed(4)}/lon/${lon.toFixed(4)}/dist/${Math.round(dist)}`,
      `https://opendata.adsb.fi/api/v2/lat/${lat.toFixed(4)}/lon/${lon.toFixed(4)}/dist/${Math.round(dist)}`
    ];

    for (const target of upstreams) {
      try {
        const up = await fetch(target, { headers: { 'User-Agent': 'Himmel-Radar-Dev/1.0' } });
        if (up.ok) {
          const text = await up.text();
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            'X-Radar-Source': new URL(target).hostname
          });
          res.end(text);
          return;
        }
      } catch {
        // try next upstream
      }
    }

    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'ADS-B Live-Quelle nicht erreichbar' }));
    return;
  }

  // Local route lookup relay
  if ((reqUrl.pathname === '/api/routes' || reqUrl.pathname === '/routes') && req.method === 'POST') {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks).toString('utf8');
    try {
      const up = await fetch('https://api.adsb.lol/api/0/routeset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'Himmel-Radar-Dev/1.0' },
        body
      });
      const text = await up.text();
      res.writeHead(up.status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(text);
    } catch (err) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: String(err) }));
    }
    return;
  }

  // Static files
  let relPath = reqUrl.pathname === '/' ? '/index.html' : reqUrl.pathname;
  relPath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(__dirname, relPath);

  if (!filePath.startsWith(__dirname) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': 'no-cache'
  });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Himmel-Radar Dev-Server läuft auf http://127.0.0.1:${PORT}/`);
});
