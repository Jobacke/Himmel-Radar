/* ==========================================================================
   Himmel-Radar · Luftfahrt-Katalog (Airlines, Typen, Rettungshubschrauber)
   ========================================================================== */

window.RADAR_VERSION = '1.0.10';

window.RADAR_CATALOG = {
  // Standard-Orte zum schnellen Ausprobieren (inkl. oberbayerische Luftrettungs-Standorte)
  defaultPlaces: [
    { id: 'muc', name: 'Flughafen MUC', lat: 48.3537, lon: 11.7750, builtin: true },
    { id: 'harlaching', name: '🚑 Harlaching (Chr. 1)', fullName: 'Klinikum Harlaching · Christoph 1 (ADAC)', lat: 48.0871, lon: 11.5550, builtin: true, heliBase: true },
    { id: 'grosshadern', name: '🚁 Großhadern (MUC 1)', fullName: 'Klinikum Großhadern · München 1 (Luftrettung)', lat: 48.1107, lon: 11.4694, builtin: true, heliBase: true },
    { id: 'murnau', name: '🚁 Murnau (Chr. Murnau)', fullName: 'BG Klinikum Murnau · Christoph Murnau (ADAC)', lat: 47.6716, lon: 11.2173, builtin: true, heliBase: true },
    { id: 'munich', name: 'München', lat: 48.1351, lon: 11.5820, builtin: true },
    { id: 'garmisch', name: 'Garmisch', lat: 47.4917, lon: 11.0955, builtin: true },
    { id: 'brenner', name: 'Brennerpass', lat: 47.0056, lon: 11.5050, builtin: true }
  ],

  // Feste Luftrettungs-Landeplätze für dezente H-Marker auf der Karte
  heliBases: [
    { id: 'harlaching', code: 'Christoph 1', shortLoc: 'Harlaching', org: 'ADAC Luftrettung · Klinikum Harlaching', lat: 48.0871, lon: 11.5550 },
    { id: 'grosshadern', code: 'München 1', shortLoc: 'Großhadern', org: 'Luftrettung · Klinikum Großhadern', lat: 48.1107, lon: 11.4694 },
    { id: 'murnau', code: 'Christoph Murnau', shortLoc: 'Murnau', org: 'ADAC Luftrettung · BG Klinikum Murnau', lat: 47.6716, lon: 11.2173 }
  ],

  // Bekannte Airlines (ICAO 3-Letter Callsign Prefix)
  airlines: {
    DLH: 'Lufthansa',
    CLH: 'Lufthansa CityLine',
    OCN: 'Discover Airlines',
    EWG: 'Eurowings',
    CFG: 'Condor',
    TUI: 'TUIfly',
    SWR: 'SWISS',
    EDW: 'Edelweiss Air',
    AUA: 'Austrian Airlines',
    BAW: 'British Airways',
    AFR: 'Air France',
    KLM: 'KLM',
    KLC: 'KLM Cityhopper',
    EZY: 'easyJet',
    EJU: 'easyJet Europe',
    RYR: 'Ryanair',
    VLG: 'Vueling',
    IBE: 'Iberia',
    ITY: 'ITA Airways',
    DLA: 'Air Dolomiti',
    UAE: 'Emirates',
    QTR: 'Qatar Airways',
    ETD: 'Etihad Airways',
    THY: 'Turkish Airlines',
    PGT: 'Pegasus Airlines',
    SXS: 'SunExpress',
    SIA: 'Singapore Airlines',
    ANA: 'All Nippon Airways',
    UAL: 'United Airlines',
    DAL: 'Delta Air Lines',
    AAL: 'American Airlines',
    ACA: 'Air Canada',
    SAS: 'SAS Scandinavian',
    FIN: 'Finnair',
    LOT: 'LOT Polish',
    TAP: 'TAP Air Portugal',
    AEE: 'Aegean Airlines',
    WZZ: 'Wizz Air',
    BCS: 'DHL Air',
    BOX: 'AeroLogic Cargo',
    GEC: 'Lufthansa Cargo',
    FDX: 'FedEx Express',
    UPS: 'UPS Airlines',
    GAF: 'Luftwaffe / Bundeswehr',
    CHX: 'ADAC / DRF Luftrettung (Christoph)',
    CHR: 'Luftrettung (Christoph)',
    DRF: 'DRF Luftrettung',
    EDW1: 'Polizei Bayern'
  },

  // Flugzeug- & Hubschraubertypen (ICAO Type Designator)
  aircraftTypes: {
    A388: 'Airbus A380-800',
    B744: 'Boeing 747-400 Jumbo',
    B748: 'Boeing 747-8 Intercontinental',
    A359: 'Airbus A350-900',
    A35K: 'Airbus A350-1000',
    A346: 'Airbus A340-600',
    A343: 'Airbus A340-300',
    A333: 'Airbus A330-300',
    A332: 'Airbus A330-200',
    A339: 'Airbus A330-900neo',
    B77W: 'Boeing 777-300ER',
    B77L: 'Boeing 777F / LR',
    B772: 'Boeing 777-200',
    B788: 'Boeing 787-8 Dreamliner',
    B789: 'Boeing 787-9 Dreamliner',
    B78X: 'Boeing 787-10 Dreamliner',
    A321: 'Airbus A321',
    A21N: 'Airbus A321neo',
    A320: 'Airbus A320',
    A20N: 'Airbus A320neo',
    A319: 'Airbus A319',
    BCS1: 'Airbus A220-100',
    BCS3: 'Airbus A220-300',
    B738: 'Boeing 737-800',
    B38M: 'Boeing 737 MAX 8',
    B737: 'Boeing 737-700',
    E190: 'Embraer E190',
    E195: 'Embraer E195',
    E295: 'Embraer E195-E2',
    CRJ9: 'Bombardier CRJ-900',
    DH8D: 'Dash 8-Q400',
    AT76: 'ATR 72-600',
    A400: 'Airbus A400M Atlas',
    C17: 'Boeing C-17 Globemaster',
    A3ST: 'Airbus Beluga',
    A337: 'Airbus BelugaXL',
    PC12: 'Pilatus PC-12',
    C172: 'Cessna 172 Skyhawk',
    C56X: 'Cessna Citation Excel',
    GLF6: 'Gulfstream G650',
    GLEX: 'Bombardier Global Express',
    // Hubschrauber & Luftrettung
    EC35: 'Airbus H135 (EC135)',
    H135: 'Airbus H135',
    EC45: 'Airbus H145 (BK117)',
    H145: 'Airbus H145',
    BK17: 'Airbus H145 / BK117',
    EC55: 'Airbus H155 (EC155)',
    AS32: 'Airbus Super Puma',
    A109: 'Leonardo AW109',
    A139: 'Leonardo AW139',
    B429: 'Bell 429',
    B412: 'Bell 412',
    B06: 'Bell 206 JetRanger',
    R44: 'Robinson R44',
    R66: 'Robinson R66',
    S76: 'Sikorsky S-76',
    NH90: 'NH90 Militärhubschrauber',
    UH1: 'Bell UH-1'
  },

  heliTypes: new Set([
    'EC35', 'H135', 'EC45', 'H145', 'BK17', 'EC55', 'AS32', 'AS50', 'AS55',
    'A109', 'A139', 'B429', 'B412', 'B06', 'R22', 'R44', 'R66', 'S76', 'NH90', 'UH1', 'MD52', 'EC20', 'EC30'
  ]),

  // Große Riesen & seltene Highlights
  specialTypes: new Set([
    'A388', 'B744', 'B748', 'A346', 'A359', 'A35K', 'B77W', 'B789', 'B78X',
    'A400', 'C17', 'A3ST', 'A337', 'AN12', 'A124', 'CONC', 'B52', 'EUFI', 'TOR'
  ])
};
