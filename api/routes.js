/**
 * Himmel-Radar · Vercel Serverless Routen- & Flugzeug-Foto-API (/api/routes)
 * Liefert echte Start/Ziel-Flugrouten (adsbdb.com + adsb.lol Fallback)
 * sowie Flugzeug-Details & hochauflösende Fotos (planespotters.net + adsbdb.com).
 */

const UA = 'Himmel-Radar/1.1 (+https://radar.vjbackhaus.de)';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  // GET /api/routes?callsign=THY9BV&hex=4baa84
  if (req.method === 'GET') {
    const callsign = String(req.query?.callsign || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const hex = String(req.query?.hex || '').trim().toLowerCase().replace(/[^a-f0-9]/g, '');

    const out = { ok: true, route: null, aircraft: null, photo: null };

    const jobs = [];
    if (callsign) {
      jobs.push(
        fetch(`https://api.adsbdb.com/v0/callsign/${encodeURIComponent(callsign)}`, {
          signal: AbortSignal.timeout(4500),
          headers: { Accept: 'application/json', 'User-Agent': UA }
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d?.response?.flightroute) out.route = d.response.flightroute;
          })
          .catch(() => {})
      );
    }

    if (hex) {
      jobs.push(
        fetch(`https://api.adsbdb.com/v0/aircraft/${encodeURIComponent(hex)}`, {
          signal: AbortSignal.timeout(4500),
          headers: { Accept: 'application/json', 'User-Agent': UA }
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d?.response?.aircraft) out.aircraft = d.response.aircraft;
          })
          .catch(() => {})
      );

      jobs.push(
        fetch(`https://api.planespotters.net/pub/photos/hex/${encodeURIComponent(hex)}`, {
          signal: AbortSignal.timeout(4500),
          headers: { Accept: 'application/json', 'User-Agent': UA }
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            const p = Array.isArray(d?.photos) ? d.photos[0] : null;
            if (p?.thumbnail_large?.src || p?.thumbnail?.src) {
              out.photo = {
                src: p.thumbnail_large?.src || p.thumbnail?.src,
                link: p.link || '',
                photographer: p.photographer || 'Planespotters.net'
              };
            }
          })
          .catch(() => {})
      );
    }

    await Promise.all(jobs);
    res.status(200).json(out);
    return;
  }

  // Legacy POST fallback
  if (req.method === 'POST') {
    try {
      const body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
      const up = await fetch('https://api.adsb.lol/api/0/routeset', {
        method: 'POST',
        signal: AbortSignal.timeout(4000),
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': UA },
        body
      });
      const text = await up.text();
      res.status(up.status).setHeader('Content-Type', 'application/json; charset=utf-8').send(text || '[]');
    } catch (err) {
      res.status(502).json({ error: String(err) });
    }
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}
