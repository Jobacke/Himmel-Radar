# Himmel-Radar (`v1.0.4`)

Dein persönliches **Live-Himmel-Radar** für **iPhone unterwegs** und **Mac** (`radar.vjbackhaus.de`): Live-Flugzeuge, Rettungshubschrauber-Spotter, ISS-Position, NOAA-Polarlicht-Index & Himmels-Sichtbarkeit für **jeden beliebigen Ort**.

## Highlights
- **Jeder Ort der Welt:** Live-GPS am iPhone (`📍 Mein Standort`), freie Ortssuche, beliebigen Punkt auf der Karte tippen oder Lieblingsorte als Favoriten merken.
- **„Am nächsten über dir“-Cockpit:** Zeigt sofort Entfernung, Flughöhe, Tempo, Kompass-Richtung und **Blickwinkel über dem Horizont** (*„Blick: NW · 32° hoch“*).
- **Rettungshubschrauber & Highlights:** Erkennt automatisch Hubschrauber / Luftrettung (Christoph, ADAC, DRF, H135/H145) sowie Riesen-Jets (A380, 747, A350) und speichert besondere Sichtungen automatisch im **Logbuch**.
- **Weltraum & Wetter live:** Aktuelle **ISS-Position & Entfernung** (inkl. Weltkarten-Sprung), **NOAA-Polarlicht-Index (Kp)** und **Open-Meteo Wolken-/Sicht-Check**.

## Sofort lokal auf dem Mac starten (inkl. Live-Flugdaten)
```bash
node dev-server.mjs
```
Danach im Browser öffnen: `http://127.0.0.1:8793/`

## Kostenloser Cloudflare Worker für `radar.vjbackhaus.de` (iPhone unterwegs über 5G)
1. Kostenloses Konto unter https://dash.cloudflare.com öffnen → **Workers & Pages → Create Worker** (z. B. `himmel-radar-relay`).
2. Den gesamten Inhalt von [worker/cloudflare-worker.js](worker/cloudflare-worker.js) einfügen und auf **Deploy** klicken.
3. Die `*.workers.dev`-URL in Himmel-Radar unter **⚙️** eintragen (oder fest als `DEFAULT_RELAY_URL` in `js/app.js` hinterlegen).
