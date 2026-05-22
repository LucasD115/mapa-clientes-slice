#!/usr/bin/env node
/**
 * Pre-geocoding offline:
 *  - Lee `public/data/clientes.xlsx`
 *  - Para cada cliente sin coords, intenta:
 *      1. localidad + partido + provincia → Nominatim
 *      2. partido + provincia              → Nominatim o hardcoded
 *      3. provincia                        → hardcoded
 *  - Aplica jitter determinístico para que no se apilen.
 *  - Asigna zona comercial.
 *  - Escribe `public/data/clientes.json` con el resultado.
 *
 * No corre el nivel "dirección" (queries Nominatim de calles llevan ~1.1s
 * cada una × 1465 = ~30 min y muchas direcciones rarito-formato fallan).
 * La precisión locality-level (~400m) es suficiente para visualizar todo el
 * volumen sobre el mapa. Para mejorar pines puntuales, usar luego el botón
 * "Re-procesar sin ubicar" dentro de la app o el upload manual.
 */
import * as XLSX from 'xlsx';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const INPUT = path.resolve(ROOT, 'public/data/clientes.xlsx');
const OUTPUT = path.resolve(ROOT, 'public/data/clientes.json');

// ============================================================
//  Centroides hardcodeados (copiados de src/config/centroides.ts)
// ============================================================
const PROVINCIAS = {
  'Buenos Aires': { lat: -36.6769, lng: -60.5588 },
  'CABA': { lat: -34.6037, lng: -58.3816 },
  'Catamarca': { lat: -27.3361, lng: -67.0192 },
  'Chaco': { lat: -26.4133, lng: -60.3814 },
  'Chubut': { lat: -43.7886, lng: -68.5266 },
  'Córdoba': { lat: -31.7128, lng: -64.4419 },
  'Corrientes': { lat: -28.7409, lng: -57.7989 },
  'Entre Ríos': { lat: -32.0588, lng: -59.2014 },
  'Formosa': { lat: -25.05, lng: -59.65 },
  'Jujuy': { lat: -23.3147, lng: -65.7681 },
  'La Pampa': { lat: -37.1316, lng: -65.4385 },
  'La Rioja': { lat: -29.6896, lng: -67.1378 },
  'Mendoza': { lat: -34.6533, lng: -68.5363 },
  'Misiones': { lat: -26.9784, lng: -54.55 },
  'Neuquén': { lat: -38.6443, lng: -70.0741 },
  'Río Negro': { lat: -40.4051, lng: -67.2293 },
  'Salta': { lat: -24.7821, lng: -65.4232 },
  'San Juan': { lat: -30.8653, lng: -68.8895 },
  'San Luis': { lat: -34.0, lng: -66.0 },
  'Santa Cruz': { lat: -48.65, lng: -69.7 },
  'Santa Fe': { lat: -30.7, lng: -60.7 },
  'Santiago del Estero': { lat: -27.7951, lng: -64.2615 },
  'Tierra del Fuego': { lat: -54.0, lng: -68.0 },
  'Tucumán': { lat: -26.8083, lng: -65.2176 },
};
const PROVINCIA_ALIASES = {
  pba: 'Buenos Aires',
  'bs as': 'Buenos Aires',
  bsas: 'Buenos Aires',
  'provincia de buenos aires': 'Buenos Aires',
  'capital federal': 'CABA',
  'ciudad de buenos aires': 'CABA',
  'ciudad autonoma de buenos aires': 'CABA',
  'ciudad autónoma de buenos aires': 'CABA',
};
const PARTIDOS = {
  'La Matanza': { lat: -34.77, lng: -58.62 },
  Morón: { lat: -34.6534, lng: -58.6198 },
  Ituzaingó: { lat: -34.6562, lng: -58.6705 },
  Hurlingham: { lat: -34.5876, lng: -58.6395 },
  'Tres de Febrero': { lat: -34.599, lng: -58.5654 },
  Merlo: { lat: -34.6651, lng: -58.728 },
  Moreno: { lat: -34.6517, lng: -58.7886 },
  'General Rodríguez': { lat: -34.6094, lng: -58.9489 },
  'Marcos Paz': { lat: -34.778, lng: -58.8324 },
  Luján: { lat: -34.5703, lng: -59.1058 },
  Mercedes: { lat: -34.6533, lng: -59.4317 },
  'Vicente López': { lat: -34.535, lng: -58.4733 },
  'San Isidro': { lat: -34.4719, lng: -58.5283 },
  'San Fernando': { lat: -34.4429, lng: -58.5594 },
  Tigre: { lat: -34.4264, lng: -58.5796 },
  'San Martín': { lat: -34.5731, lng: -58.5443 },
  'General San Martín': { lat: -34.5731, lng: -58.5443 },
  'Malvinas Argentinas': { lat: -34.5236, lng: -58.7066 },
  'José C. Paz': { lat: -34.516, lng: -58.7541 },
  'San Miguel': { lat: -34.5435, lng: -58.7128 },
  Pilar: { lat: -34.4583, lng: -58.9117 },
  Escobar: { lat: -34.3486, lng: -58.79 },
  Campana: { lat: -34.1639, lng: -58.9591 },
  Zárate: { lat: -34.0966, lng: -59.0289 },
  Avellaneda: { lat: -34.6606, lng: -58.3675 },
  Lanús: { lat: -34.7042, lng: -58.3899 },
  Lanus: { lat: -34.7042, lng: -58.3899 },
  'Lomas de Zamora': { lat: -34.7625, lng: -58.406 },
  Quilmes: { lat: -34.7203, lng: -58.254 },
  Berazategui: { lat: -34.7637, lng: -58.212 },
  'Florencio Varela': { lat: -34.8233, lng: -58.2766 },
  'Almirante Brown': { lat: -34.8211, lng: -58.3877 },
  'Esteban Echeverría': { lat: -34.8458, lng: -58.4823 },
  'Esteban Echeverria': { lat: -34.8458, lng: -58.4823 },
  Ezeiza: { lat: -34.8358, lng: -58.523 },
  'Presidente Perón': { lat: -34.905, lng: -58.409 },
  'Presidente Peron': { lat: -34.905, lng: -58.409 },
  'San Vicente': { lat: -35.0214, lng: -58.4231 },
  Cañuelas: { lat: -35.0521, lng: -58.7587 },
  'La Plata': { lat: -34.9215, lng: -57.9545 },
  Berisso: { lat: -34.8728, lng: -57.8806 },
  Ensenada: { lat: -34.8631, lng: -57.9143 },
  Brandsen: { lat: -35.1697, lng: -58.2333 },
  Magdalena: { lat: -35.0826, lng: -57.5236 },
  'Mar del Plata': { lat: -38.0023, lng: -57.5575 },
  'General Pueyrredón': { lat: -38.0055, lng: -57.5426 },
  'General Pueyrredon': { lat: -38.0055, lng: -57.5426 },
  'Bahía Blanca': { lat: -38.7196, lng: -62.2724 },
  'Bahia Blanca': { lat: -38.7196, lng: -62.2724 },
  Tandil: { lat: -37.3217, lng: -59.1332 },
  'La Costa': { lat: -36.6, lng: -56.7 },
  CABA: { lat: -34.6037, lng: -58.3816 },
  Pergamino: { lat: -33.8939, lng: -60.576 },
  'San Nicolás': { lat: -33.3275, lng: -60.2126 },
  'San Nicolas': { lat: -33.3275, lng: -60.2126 },
  Junín: { lat: -34.5894, lng: -60.9484 },
  Junin: { lat: -34.5894, lng: -60.9484 },
  Olavarría: { lat: -36.893, lng: -60.322 },
  Olavarria: { lat: -36.893, lng: -60.322 },
  Azul: { lat: -36.7769, lng: -59.8589 },
};

// Provincias extranjeras esporádicas (Uruguay/Hong Kong en este dataset)
const PROVINCIAS_EXTRA = {
  Uruguay: { lat: -34.9011, lng: -56.1645 },
  'Hong Kong': { lat: 22.3193, lng: 114.1694 },
};

const PARTIDOS_POR_ZONA = {
  'Zona Oeste Buenos Aires': ['La Matanza','Morón','Ituzaingó','Hurlingham','Tres de Febrero','Merlo','Moreno','General Rodríguez','Marcos Paz','Luján','Mercedes'],
  'Zona Norte Buenos Aires': ['Vicente López','San Isidro','San Fernando','Tigre','San Martín','General San Martín','Malvinas Argentinas','José C. Paz','San Miguel','Pilar','Escobar','Campana','Zárate'],
  'Zona Sur Buenos Aires': ['Avellaneda','Lanús','Lomas de Zamora','Quilmes','Berazategui','Florencio Varela','Almirante Brown','Esteban Echeverría','Esteban Echeverria','Ezeiza','Presidente Perón','Presidente Peron','San Vicente','Cañuelas','La Plata','Berisso','Ensenada','Brandsen','Magdalena'],
};

// ============================================================
//  Helpers
// ============================================================
function normalize(s) {
  if (s === null || s === undefined) return '';
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

const PROV_IDX = new Map();
for (const k of Object.keys(PROVINCIAS)) PROV_IDX.set(normalize(k), PROVINCIAS[k]);
for (const k of Object.keys(PROVINCIA_ALIASES)) {
  const t = PROVINCIA_ALIASES[k];
  if (PROVINCIAS[t]) PROV_IDX.set(normalize(k), PROVINCIAS[t]);
}
for (const k of Object.keys(PROVINCIAS_EXTRA)) PROV_IDX.set(normalize(k), PROVINCIAS_EXTRA[k]);

const PART_IDX = new Map();
for (const k of Object.keys(PARTIDOS)) PART_IDX.set(normalize(k), PARTIDOS[k]);

function lookupProvincia(name) {
  return name ? PROV_IDX.get(normalize(name)) ?? null : null;
}
function lookupPartido(name) {
  return name ? PART_IDX.get(normalize(name)) ?? null : null;
}

function jitter(seed, radiusMeters) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const r1 = (h % 10000) / 10000;
  const h2 = Math.imul(h ^ 0xdeadbeef, 73) >>> 0;
  const r2 = (h2 % 10000) / 10000;
  const angle = r1 * Math.PI * 2;
  const dist = Math.sqrt(r2) * radiusMeters;
  const dLat = (dist * Math.cos(angle)) / 111000;
  const dLng = (dist * Math.sin(angle)) / 111000;
  return { dLat, dLng };
}

const ES_CABA = (p) => {
  const n = normalize(p);
  return n === 'caba' || n === 'ciudad autonoma de buenos aires' || n === 'ciudad de buenos aires' || n === 'capital federal';
};
const ES_PBA = (p) => {
  const n = normalize(p);
  return n === 'buenos aires' || n === 'provincia de buenos aires' || n === 'pba';
};
const PARTIDO_TO_ZONA = (() => {
  const m = new Map();
  for (const zona of Object.keys(PARTIDOS_POR_ZONA)) {
    for (const p of PARTIDOS_POR_ZONA[zona]) m.set(normalize(p), zona);
  }
  return m;
})();
function asignarZona(c) {
  if (ES_CABA(c.provincia)) return 'CABA';
  const pz = PARTIDO_TO_ZONA.get(normalize(c.partido));
  if (pz) return pz;
  const lz = PARTIDO_TO_ZONA.get(normalize(c.localidad));
  if (lz) return lz;
  if (ES_PBA(c.provincia)) return 'Interior Buenos Aires';
  if (c.provincia) return 'Resto de Argentina';
  return 'Sin clasificar';
}

// ============================================================
//  Nominatim con cola 1 req/seg
// ============================================================
const RATE_MS = 1100;
let nextAt = 0;
async function nominatimSearch(query) {
  const wait = Math.max(0, nextAt - Date.now());
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  nextAt = Date.now() + RATE_MS;
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q', query);
  url.searchParams.set('format', 'json');
  url.searchParams.set('limit', '3');
  url.searchParams.set('accept-language', 'es');
  // No restrigimos a AR aquí porque tenemos algunas filas con provincia Uruguay/HK
  const r = await fetch(url.toString(), {
    headers: {
      'User-Agent': 'mapa-clientes-pregeocode/0.1 (https://github.com/local)',
      'Accept-Language': 'es',
    },
  });
  if (!r.ok) throw new Error(`Nominatim ${r.status}`);
  return r.json();
}

const queryCache = new Map(); // key: normalized query → { lat, lng, precise } | null

async function resolveQuery(query) {
  const key = normalize(query);
  if (queryCache.has(key)) return queryCache.get(key);
  let result = null;
  try {
    const data = await nominatimSearch(query);
    if (data && data.length > 0) {
      const first = data[0];
      result = {
        lat: parseFloat(first.lat),
        lng: parseFloat(first.lon),
        precise: data.length === 1,
      };
    }
  } catch (err) {
    console.warn(`  ! nominatim error en "${query}": ${err.message}`);
  }
  queryCache.set(key, result);
  return result;
}

// ============================================================
//  Lógica de geocoding por cliente (chain con fallback hardcoded)
// ============================================================
async function geocodeCliente(c) {
  const niveles = [];
  if (c.localidad) {
    niveles.push({
      kind: 'localidad',
      q: [c.localidad, c.partido, c.provincia, c.provincia && lookupProvincia(c.provincia) ? 'Argentina' : ''].filter(Boolean).join(', '),
      estadoOk: 'aproximado_localidad',
      jitterM: 400,
    });
  }
  if (c.partido) {
    niveles.push({
      kind: 'partido',
      q: [c.partido, c.provincia, lookupProvincia(c.provincia) ? 'Argentina' : ''].filter(Boolean).join(', '),
      estadoOk: 'aproximado_partido',
      jitterM: 3000,
    });
  }
  if (c.provincia) {
    niveles.push({
      kind: 'provincia',
      q: `${c.provincia}, Argentina`,
      estadoOk: 'aproximado_provincia',
      jitterM: 30000,
    });
  }
  if (niveles.length === 0) {
    return { ...c, estado_geocode: 'no_encontrado' };
  }

  for (const n of niveles) {
    let coords = await resolveQuery(n.q);
    if (!coords) {
      if (n.kind === 'partido') {
        const cen = lookupPartido(c.partido);
        if (cen) coords = { lat: cen.lat, lng: cen.lng, precise: false };
      } else if (n.kind === 'provincia') {
        const cen = lookupProvincia(c.provincia);
        if (cen) coords = { lat: cen.lat, lng: cen.lng, precise: false };
      } else if (n.kind === 'localidad') {
        const cen = lookupPartido(c.localidad);
        if (cen) coords = { lat: cen.lat, lng: cen.lng, precise: false };
      }
    }
    if (!coords) continue;
    const j = jitter(c.id_cliente, n.jitterM);
    return {
      ...c,
      latitud: coords.lat + j.dLat,
      longitud: coords.lng + j.dLng,
      estado_geocode: n.estadoOk,
    };
  }

  // Última red: partido sin provincia
  if (c.partido) {
    const cen = lookupPartido(c.partido);
    if (cen) {
      const j = jitter(c.id_cliente, 3000);
      return { ...c, latitud: cen.lat + j.dLat, longitud: cen.lng + j.dLng, estado_geocode: 'aproximado_partido' };
    }
  }
  return { ...c, estado_geocode: 'no_encontrado' };
}

// ============================================================
//  Main
// ============================================================
function toCliente(row) {
  // Acepta strings vacíos como undefined
  const v = (x) => (x === null || x === undefined || String(x).trim() === '' ? undefined : String(x).trim());
  const num = (x) => {
    const s = v(x);
    if (!s) return undefined;
    const n = parseFloat(s.replace(',', '.'));
    return Number.isFinite(n) ? n : undefined;
  };
  return {
    id_cliente: v(row.id_cliente) ?? `auto-${Math.random().toString(36).slice(2, 10)}`,
    nombre_cliente: v(row.nombre_cliente) ?? 'Sin nombre',
    direccion: v(row.direccion),
    localidad: v(row.localidad),
    partido: v(row.partido),
    provincia: v(row.provincia),
    codigo_postal: v(row.codigo_postal),
    vendedor: v(row.vendedor),
    telefono: v(row.telefono),
    email: v(row.email),
    observaciones: v(row.observaciones),
    latitud: num(row.latitud),
    longitud: num(row.longitud),
    estado_geocode: 'pendiente',
  };
}

async function main() {
  console.log('Leyendo', INPUT);
  const buf = fs.readFileSync(INPUT);
  const wb = XLSX.read(buf, { type: 'buffer' });
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
  console.log('Filas:', rows.length);

  const clientes = rows.map(toCliente);
  const out = [];
  let stats = {
    encontrado: 0,
    dudoso: 0,
    aproximado_localidad: 0,
    aproximado_partido: 0,
    aproximado_provincia: 0,
    no_encontrado: 0,
    manual: 0,
  };
  let lastReport = Date.now();

  for (let i = 0; i < clientes.length; i++) {
    const c = clientes[i];
    let result;
    if (c.latitud !== undefined && c.longitud !== undefined) {
      result = { ...c, estado_geocode: 'manual' };
    } else {
      result = await geocodeCliente(c);
    }
    result.zona = asignarZona(result);
    out.push(result);
    stats[result.estado_geocode]++;
    if (Date.now() - lastReport > 5000 || i === clientes.length - 1) {
      console.log(
        `  ${i + 1}/${clientes.length}  ` +
          `loc:${stats.aproximado_localidad} part:${stats.aproximado_partido} prov:${stats.aproximado_provincia} ` +
          `noenc:${stats.no_encontrado} manual:${stats.manual}`
      );
      lastReport = Date.now();
    }
  }

  fs.writeFileSync(OUTPUT, JSON.stringify(out));
  console.log('\n=== RESUMEN ===');
  console.log(stats);
  console.log('\nGuardado:', OUTPUT);
  console.log('Tamaño:', (fs.statSync(OUTPUT).size / 1024).toFixed(1), 'KB');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
