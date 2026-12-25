/**
 * Himmel-Radar · Vercel Serverless Live-Flight API (/api/flights)
 * Priorität: 1. adsb.lol (beste Bayern-/MUC-/Heli-Abdeckung)
 *            2. opendata.adsb.fi
 *            3. OpenSky Network (automatisch normiert)
 *            4. avioadsb.org (Fallback)
 */

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'X-Radar-Source');
  res.setHeader('Cache-Control', 's-maxage=5, stale-while-revalidate=5');
}

function mapOpenSkyCategory(cat) {
  if (cat === 8) return 'A7';
  if (cat === 6) return 'A5';
  if (cat === 5) return 'A4';
  if (cat === 4) return 'A3';
  if (cat === 3) return 'A2';
  if (cat === 2) return 'A1';
  if (cat === 16 || cat === 17) return 'C1';
  return '';
}

async function fetchJsonWithTimeout(url, timeoutMs = 4000) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      'Accept': 'application/json',
      'User-Agent': 'Himmel-Radar/1.0.4 (https://radar.vjbackhaus.de)'
    }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function fetchOpenSky(lat, lon, distNm) {
  const radiusKm = distNm * 1.852;
  const dLat = radiusKm / 111.32;
  const dLon = radiusKm / (111.32 * Math.max(Math.cos((lat * Math.PI) / 180), 0.2));
  const url =
    `https://opensky-network.org/api/states/all?` +
    `lamin=${(lat - dLat).toFixed(4)}&lamax=${(lat + dLat).toFixed(4)}` +
    `&lomin=${(lon - dLon).toFixed(4)}&lomax=${(lon + dLon).toFixed(4)}`;

  const data = await fetchJsonWithTimeout(url, 4500);
  const states = Array.isArray(data.states) ? data.states : [];
  const ac = states
    .filter((s) => Number.isFinite(s[5]) && Number.isFinite(s[6]))
    .map((s) => ({
      hex: s[0] || '',
      flight: (s[1] || '').trim(),
      country: s[2] || '',
      lon: s[5],
      lat: s[6],
      alt_baro: s[8] ? 'ground' : (Number.isFinite(s[7]) ? Math.round(s[7] / 0.3048) : null),
      alt_geom: Number.isFinite(s[13]) ? Math.round(s[13] / 0.3048) : null,
      gs: Number.isFinite(s[9]) ? Number((s[9] * 1.94384).toFixed(1)) : null,
      track: Number.isFinite(s[10]) ? s[10] : 0,
      baro_rate: Number.isFinite(s[11]) ? Math.round(s[11] * 196.85) : 0,
      squawk: s[14] || '',
      category: mapOpenSkyCategory(s[17])
    }));
  return { now: Date.now(), ac };
}

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  const dist = Math.min(Math.max(Number(req.query.dist) || 35, 5), 150);

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    res.status(400).json({ error: 'Ungültige Koordinaten' });
    return;
  }

  const errors = [];

  // 1. adsb.lol (stärkste Community-Abdeckung in Bayern & Europa, inkl. Luftrettung)
  try {
    const data = await fetchJsonWithTimeout(
      `https://api.adsb.lol/v2/lat/${lat.toFixed(4)}/lon/${lon.toFixed(4)}/dist/${Math.round(dist)}`,
      3800
    );
    if (Array.isArray(data.ac)) {
      res.setHeader('X-Radar-Source', 'adsb.lol');
      res.status(200).json(data);
      return;
    }
  } catch (err) {
    errors.push(`adsb.lol: ${err.message}`);
  }

  // 2. OpenSky Network (starke europäische Abdeckung)
  try {
    const data = await fetchOpenSky(lat, lon, dist);
    res.setHeader('X-Radar-Source', 'opensky-network.org');
    res.status(200).json(data);
    return;
  } catch (err) {
    errors.push(`opensky: ${err.message}`);
  }

  // 3. opendata.adsb.fi
  try {
    const data = await fetchJsonWithTimeout(
      `https://opendata.adsb.fi/api/v2/lat/${lat.toFixed(4)}/lon/${lon.toFixed(4)}/dist/${Math.round(dist)}`,
      3500
    );
    if (Array.isArray(data.ac) && data.ac.length > 0) {
      res.setHeader('X-Radar-Source', 'adsb.fi');
      res.status(200).json(data);
      return;
    }
  } catch (err) {
    errors.push(`adsb.fi: ${err.message}`);
  }

  // 4. avioadsb.org (Fallback)
  try {
    const data = await fetchJsonWithTimeout(
      `https://avioadsb.org/v1/point/${lat.toFixed(4)}/${lon.toFixed(4)}/${Math.min(Math.round(dist), 100)}`,
      3500
    );
    res.setHeader('X-Radar-Source', 'avioadsb.org');
    res.status(200).json(data);
    return;
  } catch (err) {
    errors.push(`avioadsb: ${err.message}`);
  }

  res.status(502).json({ error: 'Alle Live-Quellen aktuell nicht erreichbar', details: errors });
}
