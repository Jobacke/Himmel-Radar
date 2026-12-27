/* ==========================================================================
   Himmel-Radar · Live-Luftraum, Rettungshubschrauber, ISS & Polarlicht (v1.0.0)
   ========================================================================== */

(() => {
  'use strict';

  const STORAGE_KEYS = {
    location: 'himmel_radar_location_v1',
    places: 'himmel_radar_places_v1',
    radius: 'himmel_radar_radius_v1',
    relayUrl: 'himmel_radar_relay_url_v1',
    logbook: 'himmel_radar_logbook_v1'
  };

  // Fest eingebaute Vercel Live-API (adsb.lol -> OpenSky -> adsb.fi -> avioadsb)
  const DEFAULT_RELAY_URL = 'https://himmel-radar.vercel.app';
  const AUTO_REFRESH_MS = 10000;
  const IDLE_PAUSE_MS = 10 * 60 * 1000;
  let lastUserActivity = Date.now();
  let lastFetchTs = 0;

  const CAT = window.RADAR_CATALOG;

  /* ---- State ---- */
  const state = {
    center: loadSavedLocation(),
    radiusKm: Number(localStorage.getItem(STORAGE_KEYS.radius)) || 35,
    places: loadSavedPlaces(),
    relayUrl: (localStorage.getItem(STORAGE_KEYS.relayUrl) || DEFAULT_RELAY_URL).trim().replace(/\/+$/, ''),
    liveEnabled: true,
    sweepEnabled: true,
    pickMode: false,
    activeTab: 'all', // all | heli | special | low | log
    selectedHex: null,
    gpsFix: null,
    aircraft: [],
    iss: null,
    kp: null,
    skyWeather: null,
    logbook: loadLogbook(),
    routeCache: new Map(),
    aircraftInfoCache: new Map(),
    sourceName: ''
  };

  /* ---- DOM Refs ---- */
  const el = {
    headerVersion: document.getElementById('headerVersion'),
    footerVersion: document.getElementById('footerVersion'),
    locationSummary: document.getElementById('locationSummary'),
    locSearchForm: document.getElementById('locSearchForm'),
    locSearchInput: document.getElementById('locSearchInput'),
    btnGps: document.getElementById('btnGps'),
    btnLiveToggle: document.getElementById('btnLiveToggle'),
    liveDot: document.getElementById('liveDot'),
    liveLabel: document.getElementById('liveLabel'),
    btnRefreshNow: document.getElementById('btnRefreshNow'),
    btnRelaySettings: document.getElementById('btnRelaySettings'),
    radiusGroup: document.getElementById('radiusGroup'),
    placesGroup: document.getElementById('placesGroup'),
    btnSavePlace: document.getElementById('btnSavePlace'),
    btnPickMode: document.getElementById('btnPickMode'),
    relayBanner: document.getElementById('relayBanner'),
    relayBannerText: document.getElementById('relayBannerText'),
    btnOpenRelayFromBanner: document.getElementById('btnOpenRelayFromBanner'),
    pickBanner: document.getElementById('pickBanner'),
    btnCancelPick: document.getElementById('btnCancelPick'),

    mapPanel: document.querySelector('.map-panel'),
    hudCountChip: document.getElementById('hudCountChip'),
    hudHeliChip: document.getElementById('hudHeliChip'),
    hudEmergencyChip: document.getElementById('hudEmergencyChip'),
    btnRecenter: document.getElementById('btnRecenter'),
    btnShowIss: document.getElementById('btnShowIss'),
    btnSweepToggle: document.getElementById('btnSweepToggle'),

    closestCard: document.getElementById('closestCard'),
    lastUpdateTime: document.getElementById('lastUpdateTime'),
    closestBody: document.getElementById('closestBody'),

    issCard: document.getElementById('issCard'),
    issVisBadge: document.getElementById('issVisBadge'),
    issDistVal: document.getElementById('issDistVal'),
    issSubVal: document.getElementById('issSubVal'),
    kpBadge: document.getElementById('kpBadge'),
    kpStatusVal: document.getElementById('kpStatusVal'),
    kpSubVal: document.getElementById('kpSubVal'),
    cloudBadge: document.getElementById('cloudBadge'),
    visVal: document.getElementById('visVal'),
    weatherSubVal: document.getElementById('weatherSubVal'),

    detailCard: document.getElementById('detailCard'),
    detIcon: document.getElementById('detIcon'),
    detCallsign: document.getElementById('detCallsign'),
    detSubtitle: document.getElementById('detSubtitle'),
    detPhotoWrap: document.getElementById('detPhotoWrap'),
    detPhotoImg: document.getElementById('detPhotoImg'),
    detPhotoCredit: document.getElementById('detPhotoCredit'),
    detRoute: document.getElementById('detRoute'),
    detLook: document.getElementById('detLook'),
    detGrid: document.getElementById('detGrid'),
    detLinks: document.getElementById('detLinks'),
    btnCloseDetail: document.getElementById('btnCloseDetail'),

    listTabs: document.getElementById('listTabs'),
    cntAll: document.getElementById('cntAll'),
    cntHeli: document.getElementById('cntHeli'),
    cntSpecial: document.getElementById('cntSpecial'),
    cntLow: document.getElementById('cntLow'),
    cntLog: document.getElementById('cntLog'),
    flightList: document.getElementById('flightList'),

    sourceDot: document.getElementById('sourceDot'),
    sourceLabel: document.getElementById('sourceLabel'),

    relayModal: document.getElementById('relayModal'),
    btnCloseRelayModal: document.getElementById('btnCloseRelayModal'),
    relayForm: document.getElementById('relayForm'),
    relayUrlInput: document.getElementById('relayUrlInput'),
    btnClearLog: document.getElementById('btnClearLog'),
    toast: document.getElementById('toast')
  };

  /* ---- Storage Helpers ---- */
  function loadSavedLocation() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEYS.location) || 'null');
      if (raw && Number.isFinite(raw.lat) && Number.isFinite(raw.lon)) return raw;
    } catch {}
    return { name: 'München', lat: 48.1351, lon: 11.5820 };
  }

  function saveLocation() {
    localStorage.setItem(STORAGE_KEYS.location, JSON.stringify(state.center));
  }

  function loadSavedPlaces() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEYS.places) || 'null');
      if (Array.isArray(raw) && raw.length > 0) {
        // Neue eingebaute Orte (z. B. Harlaching & Großhadern) sauber ergänzen, eigene Favoriten behalten
        const custom = raw.filter((p) => !p.builtin && !CAT.defaultPlaces.some((d) => d.id === p.id));
        return [...CAT.defaultPlaces, ...custom];
      }
    } catch {}
    return [...CAT.defaultPlaces];
  }

  function savePlaces() {
    localStorage.setItem(STORAGE_KEYS.places, JSON.stringify(state.places));
  }

  function loadLogbook() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEYS.logbook) || 'null');
      if (Array.isArray(raw)) return raw;
    } catch {}
    return [];
  }

  function saveLogbook() {
    localStorage.setItem(STORAGE_KEYS.logbook, JSON.stringify(state.logbook.slice(0, 60)));
  }

  let toastTimer = null;
  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.hidden = true;
    }, 2800);
  }

  function escapeHtml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ---- Geo Math ---- */
  const DEG2RAD = Math.PI / 180;
  const RAD2DEG = 180 / Math.PI;

  function haversineKm(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * DEG2RAD;
    const dLon = (lon2 - lon1) * DEG2RAD;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(lat1 * DEG2RAD) * Math.cos(lat2 * DEG2RAD) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function bearingDeg(lat1, lon1, lat2, lon2) {
    const y = Math.sin((lon2 - lon1) * DEG2RAD) * Math.cos(lat2 * DEG2RAD);
    const x =
      Math.cos(lat1 * DEG2RAD) * Math.sin(lat2 * DEG2RAD) -
      Math.sin(lat1 * DEG2RAD) * Math.cos(lat2 * DEG2RAD) * Math.cos((lon2 - lon1) * DEG2RAD);
    return (Math.atan2(y, x) * RAD2DEG + 360) % 360;
  }

  function compassText(deg) {
    const dirs = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'];
    return dirs[Math.round(deg / 45) % 8];
  }

  function compassFull(deg) {
    const dirs = ['Nord', 'Nordost', 'Ost', 'Südost', 'Süd', 'Südwest', 'West', 'Nordwest'];
    return dirs[Math.round(deg / 45) % 8];
  }

  function elevationDeg(altMeters, distKm) {
    if (!Number.isFinite(altMeters) || altMeters <= 0) return 0;
    const distM = Math.max(distKm * 1000, 100);
    return Math.round(Math.atan2(altMeters, distM) * RAD2DEG);
  }

  /* ---- Aircraft Enrichment ---- */
  function enrichAircraft(raw) {
    if (!Number.isFinite(raw.lat) || !Number.isFinite(raw.lon)) return null;
    const callsign = String(raw.flight || '').trim();
    const reg = String(raw.r || '').trim();
    const typeCode = String(raw.t || '').trim().toUpperCase();
    const squawk = String(raw.squawk || '').trim();
    const category = String(raw.category || '').trim().toUpperCase();

    const distKm = haversineKm(state.center.lat, state.center.lon, raw.lat, raw.lon);
    if (distKm > state.radiusKm * 1.12) return null;

    const onGround = raw.alt_baro === 'ground';
    // Nur echte Flughafen-Bodenfahrzeuge, Tower & Leer-Transponder ausblenden (startbereite Jets bleiben sichtbar!)
    const isGroundVehicle =
      category.startsWith('C') ||
      typeCode === 'TWR' ||
      typeCode === 'GND' ||
      /^(TWR|TXL|FM\d|OPS|FIRE|RFF|GND|@+)/i.test(callsign);
    if (isGroundVehicle) return null;
    if (onGround && !callsign && !reg) return null;

    const bearing = bearingDeg(state.center.lat, state.center.lon, raw.lat, raw.lon);
    const altFt = onGround ? 0 : (Number.isFinite(raw.alt_baro) ? raw.alt_baro : (Number.isFinite(raw.alt_geom) ? raw.alt_geom : null));
    const altM = altFt !== null ? Math.round(altFt * 0.3048) : null;
    const elev = altM !== null ? elevationDeg(altM, distKm) : null;

    const speedKt = Number.isFinite(raw.gs) ? Math.round(raw.gs) : null;
    const speedKmh = speedKt !== null ? Math.round(speedKt * 1.852) : null;
    const vRate = Number.isFinite(raw.baro_rate) ? raw.baro_rate : (Number.isFinite(raw.geom_rate) ? raw.geom_rate : 0);
    const track = Number.isFinite(raw.track) ? raw.track : (Number.isFinite(raw.true_heading) ? raw.true_heading : 0);

    // Helicopter & Rescue Heli Detection
    const isHeli =
      category === 'A7' ||
      CAT.heliTypes.has(typeCode) ||
      /^(CHX|CHR|DRF|ADAC|HELI|EDELWEISS|POL|SAR)/i.test(callsign) ||
      /^D-H[A-Z]{3}$/i.test(reg);

    const isRescueHeli =
      isHeli && (/^(CHX|CHR|DRF|ADAC|SAR)/i.test(callsign) || /^D-H(X|Y|D|R|L|S)/i.test(reg));

    // Special / Widebody / Emergency Detection
    const isEmergency = squawk === '7700' || squawk === '7600' || squawk === '7500';
    const isSpecial =
      isEmergency ||
      isRescueHeli ||
      CAT.specialTypes.has(typeCode) ||
      category === 'A5' ||
      /^GAF/i.test(callsign);

    const prefix3 = callsign.slice(0, 3).toUpperCase();
    const airline =
      String(raw.ownOp || '').trim() ||
      CAT.airlines[prefix3] ||
      (isRescueHeli ? 'Luftrettung / Rettungshubschrauber' : isHeli ? 'Hubschrauber' : (raw.country || ''));
    const modelName =
      String(raw.desc || '').trim() ||
      CAT.aircraftTypes[typeCode] ||
      (typeCode ? `Typ ${typeCode}` : (isHeli ? 'Hubschrauber' : 'Flugzeug'));

    return {
      hex: String(raw.hex || '').toLowerCase(),
      callsign: callsign || reg || String(raw.hex || 'UNBEKANNT').toUpperCase(),
      rawCallsign: callsign,
      reg,
      typeCode,
      modelName,
      airline,
      squawk,
      category,
      lat: raw.lat,
      lon: raw.lon,
      distKm,
      bearing,
      compass: compassText(bearing),
      compassLong: compassFull(bearing),
      altFt,
      altM,
      onGround,
      elev,
      speedKt,
      speedKmh,
      mach: Number.isFinite(raw.mach) ? raw.mach : null,
      oat: Number.isFinite(raw.oat) ? raw.oat : null,
      vRate,
      track,
      isHeli,
      isRescueHeli,
      isSpecial,
      isEmergency
    };
  }

  /* ---- Leaflet Map Setup ---- */
  let map, centerMarker, rangeLayer, routeLineLayer, aircraftLayer, issMarker;
  const acMarkersByHex = new Map();

  function initMap() {
    map = L.map('radarMap', {
      center: [state.center.lat, state.center.lon],
      zoom: zoomForRadius(state.radiusKm),
      zoomControl: true,
      preferCanvas: true
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 18
    }).addTo(map);

    rangeLayer = L.layerGroup().addTo(map);
    routeLineLayer = L.layerGroup().addTo(map);
    aircraftLayer = L.layerGroup().addTo(map);
    renderHeliBaseMarkers();

    map.on('click', (ev) => {
      if (!state.pickMode) return;
      setPickMode(false);
      const { lat, lng } = ev.latlng;
      setRadarCenter(lat, lng, `${lat.toFixed(3)}°N, ${lng.toFixed(3)}°O`, true);
      reverseGeocodeName(lat, lng);
    });

    renderRadarRings();
  }

  function zoomForRadius(km) {
    if (km <= 15) return 11;
    if (km <= 35) return 10;
    if (km <= 60) return 9;
    if (km <= 100) return 8;
    return 7;
  }

  function renderHeliBaseMarkers() {
    if (!Array.isArray(CAT.heliBases)) return;
    CAT.heliBases.forEach((base) => {
      const icon = L.divIcon({
        className: 'helibase-marker-wrap',
        html: `<div class="helibase-pill" title="${escapeHtml(base.code)} — ${escapeHtml(base.org)}"><span class="helibase-h">H</span><span>${escapeHtml(base.code)}</span></div>`,
        iconSize: [94, 22],
        iconAnchor: [47, 11]
      });
      const m = L.marker([base.lat, base.lon], { icon, zIndexOffset: 240 }).addTo(map);
      m.on('click', (ev) => {
        L.DomEvent.stopPropagation(ev);
        setRadarCenter(base.lat, base.lon, `${base.code} (${base.shortLoc || base.id})`, true);
        showToast(`🚁 Radar auf ${base.code} (${base.org}) zentriert`);
      });
    });
  }

  function renderRadarRings() {
    rangeLayer.clearLayers();
    const { lat, lon } = state.center;
    const steps = [state.radiusKm / 3, (state.radiusKm * 2) / 3, state.radiusKm];

    steps.forEach((rKm, idx) => {
      L.circle([lat, lon], {
        radius: rKm * 1000,
        color: idx === 2 ? '#10b981' : 'rgba(16, 185, 129, 0.45)',
        weight: idx === 2 ? 1.5 : 1,
        dashArray: idx === 2 ? null : '5 6',
        fillColor: '#10b981',
        fillOpacity: idx === 0 ? 0.04 : 0.015,
        interactive: false
      }).addTo(rangeLayer);
    });

    const gpsNearCenter = state.gpsFix && haversineKm(lat, lon, state.gpsFix.lat, state.gpsFix.lon) < 0.35;
    const centerIcon = L.divIcon({
      className: `radar-center-marker ${state.sweepEnabled ? '' : 'sweep-off'}`,
      html: `<div class="radar-sweep-arm"></div><div class="radar-center-dot"></div>${gpsNearCenter ? '' : `<div class="radar-center-label">📍 ${escapeHtml(state.center.name)}</div>`}`,
      iconSize: [24, 24],
      iconAnchor: [12, 12]
    });

    centerMarker = L.marker([lat, lon], { icon: centerIcon, interactive: false, zIndexOffset: 200 }).addTo(rangeLayer);

    // Separate pulsing blue GPS location marker whenever user activated "Mein Standort"
    if (state.gpsFix && Number.isFinite(state.gpsFix.lat) && Number.isFinite(state.gpsFix.lon)) {
      const gpsIcon = L.divIcon({
        className: 'user-gps-marker',
        html: `<div class="user-gps-pulse"></div><div class="user-gps-dot"></div><div class="user-gps-label">📍 ${escapeHtml(state.gpsFix.name || 'Mein Standort')}</div>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11]
      });
      L.marker([state.gpsFix.lat, state.gpsFix.lon], { icon: gpsIcon, interactive: false, zIndexOffset: 260 }).addTo(rangeLayer);
    }
  }

  function aircraftSvg(ac) {
    const color = ac.isEmergency
      ? '#ff2a5c'
      : ac.isHeli
      ? '#ff4d79'
      : ac.isSpecial
      ? '#f5b82e'
      : '#38bdf8';

    if (ac.isHeli) {
      return `
        <svg class="ac-marker-svg" viewBox="0 0 32 32" style="transform: rotate(${Math.round(ac.track)}deg)">
          <line x1="6" y1="6" x2="26" y2="26" stroke="${color}" stroke-width="2.2" stroke-linecap="round" opacity="0.85"/>
          <line x1="26" y1="6" x2="6" y2="26" stroke="${color}" stroke-width="2.2" stroke-linecap="round" opacity="0.85"/>
          <ellipse cx="16" cy="15" rx="4.2" ry="6.2" fill="${color}"/>
          <line x1="16" y1="21" x2="16" y2="29" stroke="${color}" stroke-width="2.4" stroke-linecap="round"/>
          <line x1="12.5" y1="28.5" x2="19.5" y2="28.5" stroke="${color}" stroke-width="2" stroke-linecap="round"/>
        </svg>`;
    }

    return `
      <svg class="ac-marker-svg" viewBox="0 0 32 32" style="transform: rotate(${Math.round(ac.track)}deg)">
        <path d="M16 3 L18.5 11.5 L28 16.5 L28 19.2 L18.5 16.6 L17.8 23.5 L22 26.2 L22 28.4 L16 26.8 L10 28.4 L10 26.2 L14.2 23.5 L13.5 16.6 L4 19.2 L4 16.5 L13.5 11.5 Z" fill="${color}"/>
      </svg>`;
  }

  function renderAircraftMarkers() {
    const seen = new Set();

    state.aircraft.forEach((ac) => {
      seen.add(ac.hex);
      const cls = `ac-marker-wrap${ac.isHeli ? ' is-heli' : ''}${ac.isSpecial ? ' is-special' : ''}${state.selectedHex === ac.hex ? ' selected' : ''}`;
      const icon = L.divIcon({
        className: cls,
        html: `${aircraftSvg(ac)}<span class="ac-marker-tag">${escapeHtml(ac.callsign)}</span>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14]
      });

      const existing = acMarkersByHex.get(ac.hex);
      if (existing) {
        existing.setLatLng([ac.lat, ac.lon]);
        existing.setIcon(icon);
      } else {
        const m = L.marker([ac.lat, ac.lon], { icon, zIndexOffset: ac.isHeli ? 500 : ac.isSpecial ? 400 : 300 });
        m.on('click', (ev) => {
          L.DomEvent.stopPropagation(ev);
          selectAircraft(ac.hex);
        });
        m.addTo(aircraftLayer);
        acMarkersByHex.set(ac.hex, m);
      }
    });

    for (const [hex, marker] of acMarkersByHex.entries()) {
      if (!seen.has(hex)) {
        aircraftLayer.removeLayer(marker);
        acMarkersByHex.delete(hex);
      }
    }
  }

  function renderIssMarker() {
    if (!state.iss) return;
    const icon = L.divIcon({
      className: '',
      html: `<div class="iss-marker-pill">🛰️ ISS · ${Math.round(state.iss.altitude)} km</div>`,
      iconSize: [110, 24],
      iconAnchor: [55, 12]
    });
    if (issMarker) {
      issMarker.setLatLng([state.iss.latitude, state.iss.longitude]);
      issMarker.setIcon(icon);
    } else {
      issMarker = L.marker([state.iss.latitude, state.iss.longitude], { icon, zIndexOffset: 700 }).addTo(map);
    }
  }

  /* ---- Data Fetching: Direct CORS Live Flights (avioadsb.org) + optional Relay ---- */
  function resolveFlightsRequest(lat, lon, distNm) {
    const isVercel = location.hostname.endsWith('.vercel.app');
    if (isVercel && !localStorage.getItem(STORAGE_KEYS.relayUrl)) {
      return {
        url: `/api/flights?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&dist=${distNm}`,
        source: 'adsb.lol'
      };
    }
    if (state.relayUrl) {
      const base = state.relayUrl.replace(/\/+$/, '');
      const path = base.includes('.vercel.app') ? '/api/flights' : '/flights';
      return {
        url: `${base}${path}?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&dist=${distNm}`,
        source: 'adsb.lol (Vercel)'
      };
    }
    // Fallback direkt im Browser (avioadsb.org)
    const clampedDist = Math.min(distNm, 100);
    return {
      url: `https://avioadsb.org/v1/point/${lat.toFixed(4)}/${lon.toFixed(4)}/${clampedDist}`,
      source: 'avioadsb.org'
    };
  }

  function resolveRoutesEndpoint() {
    const isVercel = location.hostname.endsWith('.vercel.app');
    if (isVercel && !localStorage.getItem(STORAGE_KEYS.relayUrl)) return '/api/routes';
    if (state.relayUrl) {
      const base = state.relayUrl.replace(/\/+$/, '');
      return `${base}${base.includes('.vercel.app') ? '/api/routes' : '/routes'}`;
    }
    return null;
  }

  async function fetchFlights(force = false) {
    const now = Date.now();
    // Sanfter Cooldown gegen Doppel-Abrufe
    const minInterval = state.relayUrl ? 3000 : 9500;
    if (!force && now - lastFetchTs < minInterval) {
      return;
    }
    lastFetchTs = now;

    const distNm = Math.max(8, Math.round(state.radiusKm / 1.852));
    const req = resolveFlightsRequest(state.center.lat, state.center.lon, distNm);

    try {
      const res = await fetch(req.url, { cache: 'no-store' });
      if (res.status === 429) {
        const retry = res.headers.get('Retry-After') || '10';
        el.sourceDot.classList.add('warn');
        el.sourceLabel.textContent = `Kurze Pause (${retry}s Rate-Limit)`;
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const src = res.headers.get('X-Radar-Source') || req.source;
      const remaining = res.headers.get('X-RateLimit-Remaining');
      const json = await res.json();
      const rawList = Array.isArray(json.ac) ? json.ac : [];

      state.aircraft = rawList
        .map(enrichAircraft)
        .filter(Boolean)
        .sort((a, b) => a.distKm - b.distKm);

      state.sourceName = src;
      el.relayBanner.hidden = true;
      el.sourceDot.classList.remove('warn');
      const quotaInfo = remaining ? ` · ${remaining} Abrufe übrig` : '';
      el.sourceLabel.textContent = `Live: ${src} · ${state.aircraft.length} Flugobjekte${quotaInfo}`;
      el.lastUpdateTime.textContent = `Stand ${new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;

      recordNotableSpottings(state.aircraft);
      renderAllFlightViews();
    } catch (err) {
      el.sourceDot.classList.add('warn');
      el.sourceLabel.textContent = `Verbindungsfehler (${err.message})`;
      el.relayBanner.hidden = false;
      el.relayBannerText.textContent = `Live-Quelle aktuell nicht erreichbar (${err.message}). Tipp auf ↻ für einen neuen Versuch.`;
    }
  }

  async function fetchEnrichedFlightData(ac) {
    const cacheKey = `${ac.hex}|${ac.rawCallsign || ''}`;
    if (state.aircraftInfoCache.has(cacheKey)) {
      return state.aircraftInfoCache.get(cacheKey);
    }

    const result = { route: null, aircraft: null, photo: null };
    const cleanCall = (ac.rawCallsign || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const cleanHex = (ac.hex || '').trim().toLowerCase().replace(/[^a-f0-9]/g, '');

    const jobs = [];
    // 1. Direct CORS-friendly adsbdb.com lookup for Start -> Destination route
    if (cleanCall) {
      jobs.push(
        fetch(`https://api.adsbdb.com/v0/callsign/${encodeURIComponent(cleanCall)}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d?.response?.flightroute) result.route = d.response.flightroute;
          })
          .catch(() => {})
      );
    }
    // 2. Direct CORS-friendly adsbdb.com lookup for exact aircraft details + photo
    if (cleanHex) {
      jobs.push(
        fetch(`https://api.adsbdb.com/v0/aircraft/${encodeURIComponent(cleanHex)}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d?.response?.aircraft) result.aircraft = d.response.aircraft;
          })
          .catch(() => {})
      );
    }
    // 3. Vercel /api/routes (also fetches high-res Planespotters photo with clean User-Agent)
    const endpoint = resolveRoutesEndpoint();
    if (endpoint && (cleanCall || cleanHex)) {
      const qs = new URLSearchParams();
      if (cleanCall) qs.set('callsign', cleanCall);
      if (cleanHex) qs.set('hex', cleanHex);
      jobs.push(
        fetch(`${endpoint}?${qs.toString()}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d?.route && !result.route) result.route = d.route;
            if (d?.aircraft && !result.aircraft) result.aircraft = d.aircraft;
            if (d?.photo?.src) result.photo = d.photo;
          })
          .catch(() => {})
      );
    }

    await Promise.all(jobs);

    // Fallback to adsbdb aircraft photo if Planespotters had none
    if (!result.photo && (result.aircraft?.url_photo_thumbnail || result.aircraft?.url_photo)) {
      result.photo = {
        src: result.aircraft.url_photo || result.aircraft.url_photo_thumbnail,
        link: result.aircraft.url_photo || '',
        photographer: 'Airport-Data'
      };
    }

    state.aircraftInfoCache.set(cacheKey, result);
    return result;
  }

  function clearRouteOnMap() {
    routeLineLayer?.clearLayers();
  }

  function drawRouteOnMap(ac, route) {
    clearRouteOnMap();
    const o = route?.origin;
    const d = route?.destination;
    if (!o || !d || !Number.isFinite(o.latitude) || !Number.isFinite(d.latitude)) return;

    // Flown leg (Origin -> Aircraft)
    L.polyline([[o.latitude, o.longitude], [ac.lat, ac.lon]], {
      color: '#10b981',
      weight: 2.6,
      opacity: 0.88
    }).addTo(routeLineLayer);

    // Remaining leg (Aircraft -> Destination)
    L.polyline([[ac.lat, ac.lon], [d.latitude, d.longitude]], {
      color: '#f5b82e',
      weight: 2.4,
      dashArray: '7 7',
      opacity: 0.9
    }).addTo(routeLineLayer);

    const makeApMarker = (lat, lon, label) => {
      const icon = L.divIcon({
        className: 'route-airport-wrap',
        html: `<div class="route-airport-pill">${escapeHtml(label)}</div>`,
        iconSize: [70, 22],
        iconAnchor: [35, 11]
      });
      L.marker([lat, lon], { icon, interactive: false, zIndexOffset: 280 }).addTo(routeLineLayer);
    };
    makeApMarker(o.latitude, o.longitude, `🛫 ${o.iata_code || o.icao_code || 'Start'}`);
    makeApMarker(d.latitude, d.longitude, `🛬 ${d.iata_code || d.icao_code || 'Ziel'}`);
  }

  /* ---- Data Fetching: ISS, NOAA Polarlicht & Open-Meteo Sky Visibility (100% CORS-free) ---- */
  async function fetchIss() {
    try {
      const res = await fetch('https://api.wheretheiss.at/v1/satellites/25544', { cache: 'no-store' });
      if (!res.ok) return;
      const d = await res.json();
      state.iss = d;
      const dist = haversineKm(state.center.lat, state.center.lon, d.latitude, d.longitude);
      const dir = compassText(bearingDeg(state.center.lat, state.center.lon, d.latitude, d.longitude));
      el.issDistVal.textContent = `${Math.round(dist).toLocaleString('de-DE')} km`;
      el.issVisBadge.textContent = d.visibility === 'daylight' ? '☀️ Tag' : '🌑 Nacht';
      el.issSubVal.textContent = `${dir} · ${(d.velocity / 1000).toFixed(1).replace('.', ',')}k km/h`;
      renderIssMarker();
    } catch {}
  }

  async function fetchAuroraKp() {
    try {
      const res = await fetch('https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json', { cache: 'no-store' });
      if (!res.ok) return;
      const text = await res.text();
      if (!text) return null;
      const arr = JSON.parse(text);
      if (!Array.isArray(arr) || arr.length === 0) return;
      const latest = arr[arr.length - 1];
      const kp = Number(latest.Kp ?? latest[1]);
      if (!Number.isFinite(kp)) return;
      state.kp = kp;

      el.kpBadge.textContent = `Kp ${kp.toFixed(1)}`;
      if (kp >= 6) {
        el.kpStatusVal.textContent = 'Polarlicht-Chance!';
        el.kpStatusVal.style.color = '#6ee7b7';
        el.kpSubVal.textContent = 'Starker geomagnetischer Sturm';
      } else if (kp >= 4.5) {
        el.kpStatusVal.textContent = 'Erhöht / Aktiv';
        el.kpStatusVal.style.color = '#fde68a';
        el.kpSubVal.textContent = 'Leichte Sonnensturm-Aktivität';
      } else {
        el.kpStatusVal.textContent = 'Ruhig';
        el.kpStatusVal.style.color = '#f3f6fc';
        el.kpSubVal.textContent = 'Magnetfeld normal';
      }
    } catch {}
  }

  async function fetchSkyWeather() {
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${state.center.lat.toFixed(4)}&longitude=${state.center.lon.toFixed(4)}&current=temperature_2m,cloud_cover,visibility&timezone=auto`;
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) return;
      const d = await res.json();
      const cur = d.current;
      if (!cur) return;
      const clouds = Math.round(cur.cloud_cover ?? 0);
      const visKm = cur.visibility ? (cur.visibility / 1000).toFixed(0) : '—';
      const temp = cur.temperature_2m !== undefined ? `${Math.round(cur.temperature_2m)} °C` : '';
      el.cloudBadge.textContent = `${clouds}%`;
      el.visVal.textContent = clouds <= 25 ? 'Klarer Himmel' : clouds <= 65 ? 'Teils bewölkt' : 'Bewölkt';
      el.weatherSubVal.textContent = `Sicht ${visKm} km · ${temp}`;
    } catch {}
  }

  /* ---- Spotter Logbook ---- */
  function recordNotableSpottings(list) {
    const now = Date.now();
    let changed = false;

    list.forEach((ac) => {
      const notable = ac.isRescueHeli || ac.isHeli || ac.isSpecial || ac.distKm < 3.5 || (ac.altM !== null && ac.altM > 50 && ac.altM < 1200);
      if (!notable) return;

      const recentDup = state.logbook.find((e) => e.hex === ac.hex && now - e.ts < 30 * 60 * 1000);
      if (recentDup) return;

      const reason = ac.isRescueHeli
        ? '🚑 Rettungshubschrauber'
        : ac.isHeli
        ? '🚁 Hubschrauber'
        : ac.isEmergency
        ? `🚨 Squawk ${ac.squawk}`
        : CAT.specialTypes.has(ac.typeCode)
        ? `✨ ${ac.modelName}`
        : ac.distKm < 3.5
        ? `🎯 Direkt über dir (${ac.distKm.toFixed(1)} km)`
        : `⬇️ Tiefflug (${ac.altM} m)`;

      state.logbook.unshift({
        hex: ac.hex,
        callsign: ac.callsign,
        modelName: ac.modelName,
        airline: ac.airline,
        reason,
        place: state.center.name,
        distKm: Number(ac.distKm.toFixed(1)),
        altM: ac.altM,
        ts: now
      });
      changed = true;
    });

    if (changed) saveLogbook();
  }

  /* ---- UI Rendering ---- */
  function renderPlaces() {
    el.placesGroup.innerHTML = state.places
      .map((p) => {
        const isCurrent = Math.abs(p.lat - state.center.lat) < 0.008 && Math.abs(p.lon - state.center.lon) < 0.008;
        return `
          <button type="button" class="place-chip ${p.heliBase ? 'heli-place' : ''} ${isCurrent ? 'active' : ''}" data-place-id="${escapeHtml(p.id)}" title="${escapeHtml(p.fullName || p.name)}">
            <span>${escapeHtml(p.name)}</span>
            ${p.builtin ? '' : `<span class="del-place" data-del-place="${escapeHtml(p.id)}" title="Favorit entfernen">×</span>`}
          </button>`;
      })
      .join('');

    el.locationSummary.textContent = `${state.center.name} · ${state.radiusKm} km`;
  }

  function renderAllFlightViews() {
    renderAircraftMarkers();
    renderHudChips();
    renderClosestHero();
    renderFlightList();
    if (state.selectedHex) {
      const selected = state.aircraft.find((a) => a.hex === state.selectedHex);
      if (selected) renderDetailCard(selected);
    }
  }

  function renderHudChips() {
    const helis = state.aircraft.filter((a) => a.isHeli);
    const emergencies = state.aircraft.filter((a) => a.isEmergency);
    el.hudCountChip.textContent = `✈️ ${state.aircraft.length} ${state.aircraft.length === 1 ? 'Objekt' : 'Objekte'}`;
    el.hudHeliChip.hidden = helis.length === 0;
    el.hudHeliChip.textContent = `🚁 ${helis.length} ${helis.length === 1 ? 'Heli' : 'Helis'}`;
    el.hudEmergencyChip.hidden = emergencies.length === 0;
  }

  function renderClosestHero() {
    // Bevorzuge fliegende Maschinen über rollenden Jets am Flughafen
    const ac = state.aircraft.find((a) => !a.onGround) || state.aircraft[0];
    if (!ac) {
      el.closestCard.classList.remove('is-heli');
      el.closestBody.innerHTML = `<p class="empty-hint">Aktuell kein Flugzeug im ${state.radiusKm}-km-Umkreis um ${escapeHtml(state.center.name)} erkannt.</p>`;
      return;
    }

    el.closestCard.classList.toggle('is-heli', ac.isHeli);
    const vTrend = ac.vRate > 250 ? '↗ steigt' : ac.vRate < -250 ? '↘ sinkt' : '→ stabil';
    const altText = ac.onGround ? 'Am Boden' : ac.altM !== null ? `${ac.altM.toLocaleString('de-DE')} m` : '—';
    const speedText = ac.speedKmh !== null ? `${ac.speedKmh} km/h` : '—';
    const lookHint = ac.elev !== null && ac.elev > 1 ? `Blick: ${ac.compass} · ${ac.elev}° hoch` : `Richtung ${ac.compassLong}`;

    el.closestBody.innerHTML = `
      <div class="hero-main" data-select-hex="${ac.hex}">
        <div>
          <div class="hero-title">
            <span>${ac.isHeli ? '🚁' : '✈️'} ${escapeHtml(ac.callsign)}</span>
            ${ac.isRescueHeli ? '<span class="tag-badge tag-heli">Luftrettung</span>' : ac.isSpecial ? '<span class="tag-badge tag-special">Highlight</span>' : ''}
          </div>
          <div class="hero-sub">${escapeHtml([ac.airline, ac.modelName].filter(Boolean).join(' · '))}</div>
          <div class="hero-metrics">
            <span class="metric-chip">📏 ${ac.distKm.toFixed(1)} km</span>
            <span class="metric-chip">⬆️ ${altText} ${vTrend}</span>
            <span class="metric-chip">💨 ${speedText}</span>
            <span class="metric-chip look">👀 ${lookHint}</span>
          </div>
        </div>
        <div class="compass-dial" title="Richtung vom Radar-Zentrum: ${Math.round(ac.bearing)}° (${ac.compassLong})">
          <div class="compass-arrow" style="transform: rotate(${Math.round(ac.bearing)}deg)">↑</div>
          <div class="compass-dir">${ac.compass}</div>
        </div>
      </div>
    `;
  }

  function renderFlightList() {
    const helis = state.aircraft.filter((a) => a.isHeli);
    const specials = state.aircraft.filter((a) => a.isSpecial);
    const lows = state.aircraft.filter((a) => !a.onGround && a.altM !== null && a.altM < 3000);

    el.cntAll.textContent = String(state.aircraft.length);
    el.cntHeli.textContent = String(helis.length);
    el.cntSpecial.textContent = String(specials.length);
    el.cntLow.textContent = String(lows.length);
    el.cntLog.textContent = String(state.logbook.length);

    if (state.activeTab === 'log') {
      if (state.logbook.length === 0) {
        el.flightList.innerHTML = `<p class="empty-hint">Noch keine besonderen Sichtungen geloggt. Rettungshubschrauber, Riesen-Jets &amp; nahe Überflüge landen automatisch hier!</p>`;
        return;
      }
      el.flightList.innerHTML = state.logbook
        .map((item) => {
          const time = new Date(item.ts).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
          return `
            <div class="flight-row">
              <div class="flight-left">
                <div class="flight-info">
                  <div class="flight-callsign">${escapeHtml(item.callsign)} <span class="tag-badge tag-special">${escapeHtml(item.reason)}</span></div>
                  <div class="flight-meta">${escapeHtml([item.airline, item.modelName, item.place].filter(Boolean).join(' · '))}</div>
                </div>
              </div>
              <div class="flight-right">
                <div class="flight-dist">${item.distKm} km</div>
                <div class="flight-alt">${time}</div>
              </div>
            </div>`;
        })
        .join('');
      return;
    }

    const list =
      state.activeTab === 'heli'
        ? helis
        : state.activeTab === 'special'
        ? specials
        : state.activeTab === 'low'
        ? lows
        : state.aircraft;

    if (list.length === 0) {
      el.flightList.innerHTML = `<p class="empty-hint">Aktuell keine passenden Flugobjekte in dieser Kategorie.</p>`;
      return;
    }

    el.flightList.innerHTML = list
      .map((ac) => {
        const altStr = ac.onGround ? 'Boden' : ac.altM !== null ? `${ac.altM.toLocaleString('de-DE')} m` : '—';
        return `
          <div class="flight-row ${ac.isHeli ? 'is-heli' : ac.isSpecial ? 'is-special' : ''} ${state.selectedHex === ac.hex ? 'selected' : ''}" data-select-hex="${ac.hex}">
            <div class="flight-left">
              <span class="flight-emoji">${ac.isHeli ? '🚁' : ac.isSpecial ? '✨' : '✈️'}</span>
              <div class="flight-info">
                <div class="flight-callsign">
                  <span>${escapeHtml(ac.callsign)}</span>
                  ${ac.isRescueHeli ? '<span class="tag-badge tag-heli">Rettung</span>' : ac.typeCode ? `<span class="tag-badge" style="background:rgba(255,255,255,0.08);color:#cbd5e1">${escapeHtml(ac.typeCode)}</span>` : ''}
                </div>
                <div class="flight-meta">${escapeHtml([ac.airline, ac.modelName].filter(Boolean).join(' · '))}</div>
              </div>
            </div>
            <div class="flight-right">
              <div class="flight-dist">${ac.distKm.toFixed(1)} km ${ac.compass}</div>
              <div class="flight-alt">${altStr}${ac.speedKmh ? ` · ${ac.speedKmh} km/h` : ''}</div>
            </div>
          </div>`;
      })
      .join('');
  }

  async function selectAircraft(hex) {
    state.selectedHex = hex;
    const ac = state.aircraft.find((a) => a.hex === hex);
    if (!ac) return;
    clearRouteOnMap();
    renderAircraftMarkers();
    renderFlightList();
    renderDetailCard(ac);
    map.panTo([ac.lat, ac.lon], { animate: true, duration: 0.4 });

    // Scroll detail card immediately into view so it's never hidden above a scrolled list!
    el.detailCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    // Show immediate loading status for route & aircraft photo
    el.detPhotoWrap.hidden = true;
    el.detRoute.hidden = false;
    el.detRoute.innerHTML = '<div class="detail-route-loading">🛫 Lade Flugroute (Start → Ziel) &amp; Flugzeug-Details…</div>';

    const enriched = await fetchEnrichedFlightData(ac);
    if (state.selectedHex !== ac.hex) return;

    // 1. Real aircraft photo
    if (enriched.photo?.src) {
      el.detPhotoImg.src = enriched.photo.src;
      el.detPhotoImg.alt = `${ac.callsign} · ${ac.modelName || ''}`;
      el.detPhotoCredit.textContent = `📸 ${enriched.photo.photographer || 'Foto'}`;
      el.detPhotoCredit.href = enriched.photo.link || enriched.photo.src;
      el.detPhotoWrap.hidden = false;
    }

    // 2. Enriched aircraft details (exact model, manufacturer, registration, country)
    if (enriched.aircraft) {
      const info = enriched.aircraft;
      const fullModel = [info.manufacturer, info.type].filter(Boolean).join(' ') || ac.modelName;
      const owner = info.registered_owner || ac.airline;
      const reg = info.registration || ac.reg;
      el.detSubtitle.textContent = [owner, fullModel, reg ? `Reg. ${reg}` : '', info.registered_owner_country_name || ''].filter(Boolean).join(' · ');
    }

    // 3. Real Start -> Destination Route + Progress + Map Path
    const r = enriched.route;
    if (r && r.origin && r.destination) {
      const o = r.origin;
      const d = r.destination;
      const oCode = o.iata_code || o.icao_code || '—';
      const dCode = d.iata_code || d.icao_code || '—';
      const oCity = (o.municipality || o.name || '').split(',').pop().trim() || o.name || '';
      const dCity = (d.municipality || d.name || '').split(',').pop().trim() || d.name || '';

      let progressHtml = '';
      let metaText = `${o.name || oCity} → ${d.name || dCity}`;
      if (Number.isFinite(o.latitude) && Number.isFinite(d.latitude)) {
        const totalKm = Math.max(1, haversineKm(o.latitude, o.longitude, d.latitude, d.longitude));
        const remKm = haversineKm(ac.lat, ac.lon, d.latitude, d.longitude);
        const flownPct = Math.max(2, Math.min(98, Math.round(((totalKm - remKm) / totalKm) * 100)));
        const speedRef = ac.speedKmh && ac.speedKmh > 120 ? ac.speedKmh : 760;
        const etaMin = Math.max(1, Math.round((remKm / speedRef) * 60));
        const etaStr = etaMin >= 60 ? `${Math.floor(etaMin / 60)} Std. ${etaMin % 60} Min.` : `${etaMin} Min.`;

        progressHtml = `
          <div class="route-progress-track">
            <div class="route-progress-fill" style="width:${flownPct}%"></div>
            <span class="route-progress-plane" style="left:${flownPct}%">✈️</span>
          </div>
        `;
        metaText = `Gesamt ${Math.round(totalKm).toLocaleString('de-DE')} km · noch ${Math.round(remKm).toLocaleString('de-DE')} km (~${etaStr})`;
        drawRouteOnMap(ac, r);
      }

      el.detRoute.innerHTML = `
        <div class="route-endpoints">
          <div class="route-ep">
            <span class="route-iata">${escapeHtml(oCode)}</span>
            <span class="route-city">${escapeHtml(oCity)}</span>
            <span class="route-country">${escapeHtml(o.country_name || '')}</span>
          </div>
          <span class="route-arrow-mid">➔</span>
          <div class="route-ep dest">
            <span class="route-iata">${escapeHtml(dCode)}</span>
            <span class="route-city">${escapeHtml(dCity)}</span>
            <span class="route-country">${escapeHtml(d.country_name || '')}</span>
          </div>
        </div>
        ${progressHtml}
        <div class="route-meta-row">
          <span>${escapeHtml(metaText)}</span>
          ${Number.isFinite(o.latitude) && Number.isFinite(d.latitude) ? '<button type="button" class="route-fit-btn" id="btnFitRoute">🗺️ Ganze Route</button>' : ''}
        </div>
      `;
      el.detRoute.hidden = false;

      document.getElementById('btnFitRoute')?.addEventListener('click', () => {
        const bounds = L.latLngBounds([
          [o.latitude, o.longitude],
          [ac.lat, ac.lon],
          [d.latitude, d.longitude]
        ]);
        map.fitBounds(bounds, { padding: [44, 44], maxZoom: 10 });
      });
    } else {
      el.detRoute.innerHTML = `<div class="detail-route-loading">ℹ️ Für ${escapeHtml(ac.callsign)} ist aktuell keine Linien-Route hinterlegt (z. B. Privat-/Charter-/Heli-Flug).</div>`;
    }
  }

  function renderDetailCard(ac) {
    el.detailCard.hidden = false;
    el.detIcon.textContent = ac.isHeli ? '🚁' : '✈️';
    el.detCallsign.textContent = ac.callsign;

    const cachedInfo = state.aircraftInfoCache.get(ac.hex);
    if (cachedInfo?.aircraft) {
      const info = cachedInfo.aircraft;
      const fullModel = [info.manufacturer, info.type].filter(Boolean).join(' ') || ac.modelName;
      const owner = info.registered_owner || ac.airline;
      const reg = info.registration || ac.reg;
      el.detSubtitle.textContent = [owner, fullModel, reg ? `Reg. ${reg}` : '', info.registered_owner_country_name || ''].filter(Boolean).join(' · ');
    } else {
      el.detSubtitle.textContent = [ac.airline, ac.modelName, ac.reg ? `Reg. ${ac.reg}` : ''].filter(Boolean).join(' · ');
    }

    if (cachedInfo?.route) {
      drawRouteOnMap(ac, cachedInfo.route);
    }

    const lookAngle = ac.elev !== null && ac.elev > 0 ? `ca. ${ac.elev}° über dem Horizont` : 'am Horizont';
    el.detLook.textContent = `👀 Blick-Tipp von ${state.center.name}: Richtung ${ac.compassLong} (${Math.round(ac.bearing)}°), ${lookAngle} — ${ac.distKm.toFixed(1)} km entfernt.`;

    const vTrend = ac.vRate > 250 ? `↗ +${ac.vRate} ft/min` : ac.vRate < -250 ? `↘ ${ac.vRate} ft/min` : '→ Reiseflughöhe';
    const items = [
      ['Flughöhe', ac.onGround ? 'Am Boden' : ac.altM !== null ? `${ac.altM.toLocaleString('de-DE')} m (${ac.altFt.toLocaleString('de-DE')} ft)` : '—'],
      ['Tempo', ac.speedKmh !== null ? `${ac.speedKmh} km/h${ac.mach ? ` · M ${ac.mach.toFixed(2)}` : ''}` : '—'],
      ['Steigen / Sinken', vTrend],
      ['Kurs / Richtung', `${Math.round(ac.track)}° (${compassText(ac.track)})`],
      ['Transponder', ac.squawk ? `Squawk ${ac.squawk}` : '—'],
      ac.oat !== null ? ['Außenluft oben', `${ac.oat} °C`] : ['ICAO-Kennung', ac.hex.toUpperCase()]
    ];

    el.detGrid.innerHTML = items.map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`).join('');
    el.detLinks.innerHTML = `
      <a href="https://globe.adsbexchange.com/?icao=${encodeURIComponent(ac.hex)}" target="_blank" rel="noopener">↗ ADS-B Exchange</a>
      <a href="https://www.flightradar24.com/${encodeURIComponent(ac.rawCallsign || ac.reg || '')}" target="_blank" rel="noopener">↗ Flightradar24</a>
    `;
  }

  /* ---- Location Actions (GPS, Search, Map Pick, Saved Places) ---- */
  function setRadarCenter(lat, lon, name, recenterMap = true) {
    lastUserActivity = Date.now();
    state.center = { lat, lon, name };
    saveLocation();
    renderPlaces();
    renderRadarRings();
    if (recenterMap) {
      map.setView([lat, lon], zoomForRadius(state.radiusKm), { animate: true });
    }
    fetchFlights(true);
    fetchSkyWeather();
    fetchIss();
  }

  async function reverseGeocodeName(lat, lon) {
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&accept-language=de`);
      if (!res.ok) return;
      const d = await res.json();
      const addr = d.address || {};
      const nice = addr.village || addr.town || addr.municipality || addr.suburb || addr.city || addr.county || d.name;
      if (nice) {
        state.center.name = nice;
        if (state.gpsFix) state.gpsFix.name = nice;
        saveLocation();
        renderPlaces();
        renderRadarRings();
      }
    } catch {}
  }

  function requestGpsLocation() {
    if (!navigator.geolocation) {
      showToast('GPS wird von diesem Browser nicht unterstützt');
      return;
    }
    showToast('📍 Ermittle deinen Standort…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        state.gpsFix = { lat: latitude, lon: longitude, name: 'Mein Standort' };
        el.btnGps?.classList.add('gps-active');
        setRadarCenter(latitude, longitude, 'Mein Standort', true);
        reverseGeocodeName(latitude, longitude);
        showToast('📍 Radar auf deinen Standort zentriert!');
      },
      (err) => {
        showToast(`Standort nicht verfügbar (${err.message})`);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }

  async function searchLocation(query) {
    const q = query.trim();
    if (!q) return;
    showToast(`🔍 Suche „${q}“…`);
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=de&q=${encodeURIComponent(q)}`);
      const list = await res.json();
      if (!Array.isArray(list) || list.length === 0) {
        showToast(`Ort „${q}“ nicht gefunden`);
        return;
      }
      const hit = list[0];
      const shortName = String(hit.display_name || q).split(',')[0].trim();
      setRadarCenter(Number(hit.lat), Number(hit.lon), shortName, true);
      el.locSearchInput.value = '';
      showToast(`📡 Scanne Himmel über ${shortName}`);
    } catch {
      showToast('Ortssuche aktuell nicht erreichbar');
    }
  }

  function setPickMode(active) {
    state.pickMode = active;
    el.pickBanner.hidden = !active;
    el.btnPickMode.classList.toggle('active', active);
    el.mapPanel.classList.toggle('pick-cursor', active);
  }

  /* ---- Events ---- */
  el.btnGps.addEventListener('click', requestGpsLocation);

  el.locSearchForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    searchLocation(el.locSearchInput.value);
  });

  el.radiusGroup.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-radius]');
    if (!btn) return;
    state.radiusKm = Number(btn.dataset.radius);
    localStorage.setItem(STORAGE_KEYS.radius, String(state.radiusKm));
    el.radiusGroup.querySelectorAll('.pill').forEach((p) => p.classList.toggle('active', p === btn));
    renderPlaces();
    renderRadarRings();
    map.setView([state.center.lat, state.center.lon], zoomForRadius(state.radiusKm), { animate: true });
    fetchFlights(true);
  });

  el.placesGroup.addEventListener('click', (ev) => {
    const del = ev.target.closest('[data-del-place]');
    if (del) {
      ev.stopPropagation();
      const id = del.dataset.delPlace;
      state.places = state.places.filter((p) => p.id !== id);
      savePlaces();
      renderPlaces();
      showToast('Favorit entfernt');
      return;
    }
    const chip = ev.target.closest('[data-place-id]');
    if (!chip) return;
    const p = state.places.find((x) => x.id === chip.dataset.placeId);
    if (p) setRadarCenter(p.lat, p.lon, p.name, true);
  });

  el.btnSavePlace.addEventListener('click', () => {
    const name = prompt('Unter welchem Namen soll dieser Ort gespeichert werden?', state.center.name);
    if (!name || !name.trim()) return;
    state.places.push({
      id: 'p-' + Date.now().toString(36),
      name: name.trim(),
      lat: state.center.lat,
      lon: state.center.lon,
      builtin: false
    });
    savePlaces();
    renderPlaces();
    showToast(`⭐ „${name.trim()}“ gespeichert`);
  });

  el.btnPickMode.addEventListener('click', () => setPickMode(!state.pickMode));
  el.btnCancelPick.addEventListener('click', () => setPickMode(false));

  el.btnRecenter.addEventListener('click', () => {
    map.setView([state.center.lat, state.center.lon], zoomForRadius(state.radiusKm), { animate: true });
  });

  function jumpToIss() {
    if (!state.iss) {
      showToast('ISS-Position wird noch geladen…');
      return;
    }
    map.setView([state.iss.latitude, state.iss.longitude], 4, { animate: true });
    showToast(`🛰️ ISS aktuell über ${state.iss.latitude.toFixed(1)}°, ${state.iss.longitude.toFixed(1)}°`);
  }
  el.btnShowIss.addEventListener('click', jumpToIss);
  el.issCard.addEventListener('click', jumpToIss);

  el.btnSweepToggle.addEventListener('click', () => {
    state.sweepEnabled = !state.sweepEnabled;
    el.btnSweepToggle.classList.toggle('active', state.sweepEnabled);
    renderRadarRings();
  });

  el.btnLiveToggle.addEventListener('click', () => {
    lastUserActivity = Date.now();
    state.liveEnabled = !state.liveEnabled;
    el.liveDot.classList.toggle('paused', !state.liveEnabled);
    el.liveLabel.textContent = state.liveEnabled ? 'LIVE' : 'PAUSE';
    if (state.liveEnabled) fetchFlights(true);
    showToast(state.liveEnabled ? 'Live-Aktualisierung aktiv (alle 10 Sek.)' : 'Live-Aktualisierung pausiert');
  });

  el.btnRefreshNow.addEventListener('click', () => {
    lastUserActivity = Date.now();
    fetchFlights(true);
    fetchIss();
    showToast('↻ Luftraum aktualisiert');
  });

  el.listTabs.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-tab]');
    if (!btn) return;
    state.activeTab = btn.dataset.tab;
    el.listTabs.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
    renderFlightList();
  });

  el.flightList.addEventListener('click', (ev) => {
    const row = ev.target.closest('[data-select-hex]');
    if (row) selectAircraft(row.dataset.selectHex);
  });

  el.closestBody.addEventListener('click', (ev) => {
    const hero = ev.target.closest('[data-select-hex]');
    if (hero) selectAircraft(hero.dataset.selectHex);
  });

  el.btnCloseDetail.addEventListener('click', () => {
    state.selectedHex = null;
    el.detailCard.hidden = true;
    clearRouteOnMap();
    renderAircraftMarkers();
    renderFlightList();
  });

  // Relay Modal
  function openRelayModal() {
    el.relayUrlInput.value = state.relayUrl;
    el.relayModal.hidden = false;
  }
  el.btnRelaySettings.addEventListener('click', openRelayModal);
  el.btnOpenRelayFromBanner.addEventListener('click', openRelayModal);
  el.btnCloseRelayModal.addEventListener('click', () => (el.relayModal.hidden = true));
  el.relayModal.addEventListener('click', (ev) => {
    if (ev.target === el.relayModal) el.relayModal.hidden = true;
  });

  el.relayForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const cleaned = el.relayUrlInput.value.trim().replace(/\/+$/, '');
    state.relayUrl = cleaned;
    localStorage.setItem(STORAGE_KEYS.relayUrl, cleaned);
    el.relayModal.hidden = true;
    showToast(cleaned ? 'Relay gespeichert – verbinde…' : 'Relay-URL geleert (lokaler Modus)');
    fetchFlights();
  });

  el.btnClearLog.addEventListener('click', () => {
    state.logbook = [];
    saveLogbook();
    renderFlightList();
    showToast('Sichtungs-Logbuch geleert');
  });

  /* ---- Periodic Refresh (pauses when tab is hidden or idle > 5 min to preserve free quota) ---- */
  ['pointerdown', 'keydown'].forEach((evt) => {
    window.addEventListener(evt, () => {
      lastUserActivity = Date.now();
    }, { passive: true });
  });

  setInterval(() => {
    if (document.hidden || !state.liveEnabled) return;
    if (Date.now() - lastUserActivity > IDLE_PAUSE_MS) {
      state.liveEnabled = false;
      el.liveDot.classList.add('paused');
      el.liveLabel.textContent = 'PAUSE';
      showToast('Auto-Pause nach 5 Min. Inaktivität (tippe LIVE zum Fortsetzen)');
      return;
    }
    fetchFlights(false);
  }, AUTO_REFRESH_MS);

  setInterval(() => {
    if (!document.hidden) {
      fetchIss();
    }
  }, 15000);

  setInterval(() => {
    if (!document.hidden) {
      fetchAuroraKp();
      fetchSkyWeather();
    }
  }, 10 * 60 * 1000);

  async function forceReloadNewestVersion() {
    showToast('🔄 Lade neueste Himmel-Radar-Version…');
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.update().catch(() => {})));
        await Promise.all(regs.map((r) => r.unregister().catch(() => {})));
      }
    } catch {}
    const u = new URL(window.location.href);
    u.searchParams.set('reload', String(Date.now()));
    window.location.replace(u.toString());
  }

  el.headerVersion?.addEventListener('click', forceReloadNewestVersion);
  el.footerVersion?.addEventListener('click', forceReloadNewestVersion);
  if (el.footerVersion) {
    el.footerVersion.style.cursor = 'pointer';
    el.footerVersion.title = 'Tippen zum sofortigen Neuladen';
  }

  function handleBackToWelt(ev) {
    if (window.self !== window.top) {
      ev.preventDefault();
      try {
        window.parent.postMessage({ type: 'cockpit-close' }, '*');
      } catch {}
    }
  }

  document.getElementById('btnBackWelt')?.addEventListener('click', handleBackToWelt);
  document.getElementById('footerBackWelt')?.addEventListener('click', handleBackToWelt);

  /* ---- Bootstrap ---- */
  function init() {
    el.headerVersion.textContent = `v${window.RADAR_VERSION}`;
    el.footerVersion.textContent = `v${window.RADAR_VERSION}`;

    el.radiusGroup.querySelectorAll('.pill').forEach((p) => {
      p.classList.toggle('active', Number(p.dataset.radius) === state.radiusKm);
    });

    initMap();
    renderPlaces();
    fetchFlights();
    fetchIss();
    fetchAuroraKp();
    fetchSkyWeather();

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  init();
})();
