/**
 * Himmel-Radar · Vercel Serverless Routen-Abfrage (/api/routes)
 */

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
    const up = await fetch('https://api.adsb.lol/api/0/routeset', {
      method: 'POST',
      signal: AbortSignal.timeout(4000),
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'User-Agent': 'Himmel-Radar/1.0.4 (https://radar.vjbackhaus.de)'
      },
      body
    });
    const text = await up.text();
    res.status(up.status).setHeader('Content-Type', 'application/json; charset=utf-8').send(text || '[]');
  } catch (err) {
    res.status(502).json({ error: String(err) });
  }
}
