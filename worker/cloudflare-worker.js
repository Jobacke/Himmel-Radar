/**
 * Himmel-Radar · Kostenloser Cloudflare Worker (ADS-B + OpenSky Live-Relay)
 * ------------------------------------------------------------------------
 * Nutzt adsb.lol / adsb.fi / airplanes.live und fällt bei 403 automatisch
 * nahtlos auf OpenSky Network (ohne Cloudflare-Block) zurück!
 */

const ALLOWED_ORIGINS = [
  'https://radar.vjbackhaus.de',
  'https://jobacke.github.io',
  'http://127.0.0.1:8793',
  'http://localhost:8793'
];

function corsHeaders(request) {
  const origin = request.headers.get('Origin') || '*';
  const allow = ALLOWED_ORIGINS.includes(origin) ? origin : '*';
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Expose-Headers': 'X-Radar-Source',
    'Cache-Control': 'no-store'
  };
}

function mapOpenSkyCategory(cat) {
  if (cat === 8) return 'A7'; // Rotorcraft / Helicopter
  if (cat === 6) return 'A5'; // Heavy
  if (cat === 5) return 'A4';
  if (cat === 4) return 'A3';
  if (cat === 3) return 'A2';
  if (cat === 2) return 'A1';
  if (cat === 16 || cat === 17) return 'C1'; // Ground vehicle
  return '';
}

async function fetchFromOpenSky(lat, lon, distNm) {
  const radiusKm = distNm * 1.852;
  const dLat = radiusKm / 111.32;
  const dLon = radiusKm / (111.32 * Math.max(Math.cos((lat * Math.PI) / 180), 0.2));

  const url =
    `https://opensky-network.org/api/states/all?` +
    `lamin=${(lat - dLat).toFixed(4)}&lamax=${(lat + dLat).toFixed(4)}` +
    `&lomin=${(lon - dLon).toFixed(4)}&lomax=${(lon + dLon).toFixed(4)}`;

  const res = await fetch(url, {
    headers: {
      'Accept': 'application/json',
      'User-Agent': 'Mozilla/5.0 (compatible; HimmelRadar/1.0)'
    }
  });
  if (!res.ok) throw new Error(`OpenSky HTTP ${res.status}`);
  const data = await res.json();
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

  return { now: Date.now(), ac, source: 'opensky-network.org' };
}

export default {
  async fetch(request) {
    const headers = corsHeaders(request);
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    const url = new URL(request.url);

    if (url.pathname === '/flights' || url.pathname === '/api/flights') {
      const lat = Number(url.searchParams.get('lat'));
      const lon = Number(url.searchParams.get('lon'));
      const dist = Math.min(Math.max(Number(url.searchParams.get('dist')) || 35, 5), 150);

      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        return new Response(JSON.stringify({ error: 'Ungültige Koordinaten' }), {
          status: 400,
          headers: { ...headers, 'Content-Type': 'application/json' }
        });
      }

      // 1. Erst ADS-B Community APIs versuchen (liefern Typ + Registrierung)
      const adsbTargets = [
        `https://api.adsb.lol/v2/lat/${lat.toFixed(4)}/lon/${lon.toFixed(4)}/dist/${Math.round(dist)}`,
        `https://opendata.adsb.fi/api/v2/lat/${lat.toFixed(4)}/lon/${lon.toFixed(4)}/dist/${Math.round(dist)}`,
        `https://api.airplanes.live/v2/point/${lat.toFixed(4)}/${lon.toFixed(4)}/${Math.round(dist)}`
      ];

      let lastErr = '';
      for (const target of adsbTargets) {
        try {
          const res = await fetch(target, {
            headers: {
              'Accept': 'application/json',
              'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15'
            }
          });
          if (res.ok) {
            const body = await res.text();
            return new Response(body, {
              status: 200,
              headers: {
                ...headers,
                'Content-Type': 'application/json; charset=utf-8',
                'X-Radar-Source': new URL(target).hostname
              }
            });
          }
          lastErr = `${new URL(target).hostname}: HTTP ${res.status}`;
        } catch (err) {
          lastErr = String(err);
        }
      }

      // 2. Zuverlässiger Fallback: OpenSky Network (kein Cloudflare-WAF-Block)
      try {
        const openSky = await fetchFromOpenSky(lat, lon, dist);
        return new Response(JSON.stringify(openSky), {
          status: 200,
          headers: {
            ...headers,
            'Content-Type': 'application/json; charset=utf-8',
            'X-Radar-Source': 'opensky-network.org'
          }
        });
      } catch (err) {
        lastErr += ` | ${String(err)}`;
      }

      return new Response(JSON.stringify({ error: 'Live-Quelle nicht erreichbar', detail: lastErr }), {
        status: 502,
        headers: { ...headers, 'Content-Type': 'application/json' }
      });
    }

    if ((url.pathname === '/routes' || url.pathname === '/api/routes') && request.method === 'POST') {
      try {
        const body = await request.text();
        const res = await fetch('https://api.adsb.lol/api/0/routeset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body
        });
        return new Response(await res.text(), {
          status: res.status,
          headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' }
        });
      } catch (err) {
        return new Response(JSON.stringify({ error: String(err) }), {
          status: 502,
          headers: { ...headers, 'Content-Type': 'application/json' }
        });
      }
    }

    return new Response(JSON.stringify({ ok: true, service: 'Himmel-Radar Relay', version: '1.0.1' }), {
      status: 200,
      headers: { ...headers, 'Content-Type': 'application/json' }
    });
  }
};
