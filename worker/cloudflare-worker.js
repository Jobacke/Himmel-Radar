/**
 * Himmel-Radar · Kostenloser Cloudflare Worker (ADS-B Live-Relay + Routen)
 * ------------------------------------------------------------------------
 * Free Tier: 100.000 Anfragen/Tag kostenlos, keine Kreditkarte nötig.
 *
 * Einrichtung in 60 Sekunden:
 * 1. https://dash.cloudflare.com -> Workers & Pages -> Create -> Create Worker
 * 2. Name z. B. "himmel-radar-relay" -> Deploy
 * 3. "Edit Code" anklicken, den gesamten Inhalt durch diese Datei ersetzen -> Deploy
 * 4. Die Worker-URL (z. B. https://himmel-radar-relay.<name>.workers.dev)
 *    in Himmel-Radar unter ⚙️ Relay eintragen (oder in js/app.js als Standard setzen).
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
    'Cache-Control': 'no-store'
  };
}

export default {
  async fetch(request) {
    const headers = corsHeaders(request);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    const url = new URL(request.url);

    // 1. Live-Flugzeuge im Umkreis: GET /flights?lat=48.135&lon=11.582&dist=35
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

      const upstreams = [
        `https://api.adsb.lol/v2/lat/${lat.toFixed(4)}/lon/${lon.toFixed(4)}/dist/${Math.round(dist)}`,
        `https://opendata.adsb.fi/api/v2/lat/${lat.toFixed(4)}/lon/${lon.toFixed(4)}/dist/${Math.round(dist)}`
      ];

      let lastErr = 'Unbekannter Fehler';
      for (const target of upstreams) {
        try {
          const res = await fetch(target, {
            headers: { 'User-Agent': 'Himmel-Radar/1.0 (radar.vjbackhaus.de)' }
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
          lastErr = `HTTP ${res.status} von ${new URL(target).hostname}`;
        } catch (err) {
          lastErr = String(err);
        }
      }

      return new Response(JSON.stringify({ error: 'Live-Quelle aktuell nicht erreichbar', detail: lastErr }), {
        status: 502,
        headers: { ...headers, 'Content-Type': 'application/json' }
      });
    }

    // 2. Optionale Routen-Abfrage (Start -> Ziel): POST /routes
    if ((url.pathname === '/routes' || url.pathname === '/api/routes') && request.method === 'POST') {
      try {
        const body = await request.text();
        const res = await fetch('https://api.adsb.lol/api/0/routeset', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': 'Himmel-Radar/1.0 (radar.vjbackhaus.de)'
          },
          body
        });
        const text = await res.text();
        return new Response(text, {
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

    // Health-Check
    return new Response(JSON.stringify({ ok: true, service: 'Himmel-Radar Relay', version: '1.0.0' }), {
      status: 200,
      headers: { ...headers, 'Content-Type': 'application/json' }
    });
  }
};
