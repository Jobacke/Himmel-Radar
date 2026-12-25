/**
 * Himmel-Radar · Vercel Serverless Live-Flight API (/api/flights)
 * Verschmilzt adsb.lol + OpenSky Network parallel für maximale Abdeckung
 * in Bayern, rund um MUC und bei tief fliegenden Rettungshubschraubern.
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
      'User-Agent': 'Himmel-Radar/1.0.6 (https://radar.vjbackhaus.de)'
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

  const data = await fetchJsonWithTimeout(url, 4200);
  const states = Array.isArray(data.states) ? data.states : [];
  return states
    .filter((s) => Number.isFinite(s[5]) && Number.isFinite(s[6]))
    .map((s) => ({
      hex: String(s[0] || '').toLowerCase(),
      flight: String(s[1] || '').trim(),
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

  // Parallel: adsb.lol (reichhaltigste Typ-/Heli-Daten) + OpenSky (zusätzliche europäische Empfänger)
  const [adsbRes, openSkyRes] = await Promise.allSettled([
    fetchJsonWithTimeout(
      `https://api.adsb.lol/v2/lat/${lat.toFixed(4)}/lon/${lon.toFixed(4)}/dist/${Math.round(dist)}`,
      3800
    ),
    fetchOpenSky(lat, lon, dist)
  ]);

  const merged = new Map();
  const sources = [];

  if (adsbRes.status === 'fulfilled' && Array.isArray(adsbRes.value.ac)) {
    sources.push('adsb.lol');
    for (const a of adsbRes.value.ac) {
      const hex = String(a.hex || '').toLowerCase();
      if (hex) merged.set(hex, a);
    }
  }

  if (openSkyRes.status === 'fulfilled' && Array.isArray(openSkyRes.value)) {
    sources.push('OpenSky');
    for (const o of openSkyRes.value) {
      if (!o.hex) continue;
      if (!merged.has(o.hex)) {
        merged.set(o.hex, o);
      } else {
        // Fehlende Felder (z. B. Land oder Callsign) sanft ergänzen
        const existing = merged.get(o.hex);
        if (!existing.country && o.country) existing.country = o.country;
        if (!String(existing.flight || '').trim() && o.flight) existing.flight = o.flight;
      }
    }
  }

  if (sources.length > 0) {
    res.setHeader('X-Radar-Source', sources.join(' + '));
    res.status(200).json({ now: Date.now(), ac: Array.from(merged.values()) });
    return;
  }

  // Notfall-Fallback: avioadsb.org
  try {
    const data = await fetchJsonWithTimeout(
      `https://avioadsb.org/v1/point/${lat.toFixed(4)}/${lon.toFixed(4)}/${Math.min(Math.round(dist), 100)}`,
      3500
    );
    res.setHeader('X-Radar-Source', 'avioadsb.org');
    res.status(200).json(data);
    return;
  } catch (err) {
    res.status(502).json({ error: 'Live-Quellen aktuell nicht erreichbar', detail: err.message });
  }
}
