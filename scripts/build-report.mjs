#!/usr/bin/env node
/**
 * Geocoding COMPLETO de clientes.xlsx + reporte Excel categorizado.
 *
 * Niveles intentados por cliente (en orden):
 *   1. dirección + localidad + partido + provincia → encontrado/dudoso
 *   2. localidad + partido + provincia              → aproximado_localidad (~400m jitter)
 *   3. partido + provincia                          → aproximado_partido (~3km jitter)
 *   4. provincia                                    → aproximado_provincia (~30km jitter)
 *
 * Cache persistente en `scripts/.cache/nominatim-cache.json` para resumir
 * si se corta. Outputs:
 *   - public/data/clientes.json (actualizado, con estado_geocode preciso)
 *   - public/data/clientes-report.xlsx (1 sheet resumen + 1 sheet por estado)
 */
import * as XLSX from 'xlsx';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const INPUT = path.resolve(ROOT, 'public/data/clientes.xlsx');
const OUT_JSON = path.resolve(ROOT, 'public/data/clientes.json');
const OUT_XLSX = path.resolve(ROOT, 'public/data/clientes-report.xlsx');
const CACHE_DIR = path.resolve(__dirname, '.cache');
const CACHE_FILE = path.resolve(CACHE_DIR, 'nominatim-cache.json');

// ============================================================
//  Hardcoded centroides (red de seguridad si Nominatim falla)
// ============================================================
const PROVINCIAS = {
  'Buenos Aires': { lat: -36.6769, lng: -60.5588 },
  CABA: { lat: -34.6037, lng: -58.3816 },
  Catamarca: { lat: -27.3361, lng: -67.0192 },
  Chaco: { lat: -26.4133, lng: -60.3814 },
  Chubut: { lat: -43.7886, lng: -68.5266 },
  Córdoba: { lat: -31.7128, lng: -64.4419 },
  Corrientes: { lat: -28.7409, lng: -57.7989 },
  'Entre Ríos': { lat: -32.0588, lng: -59.2014 },
  Formosa: { lat: -25.05, lng: -59.65 },
  Jujuy: { lat: -23.3147, lng: -65.7681 },
  'La Pampa': { lat: -37.1316, lng: -65.4385 },
  'La Rioja': { lat: -29.6896, lng: -67.1378 },
  Mendoza: { lat: -34.6533, lng: -68.5363 },
  Misiones: { lat: -26.9784, lng: -54.55 },
  Neuquén: { lat: -38.6443, lng: -70.0741 },
  'Río Negro': { lat: -40.4051, lng: -67.2293 },
  Salta: { lat: -24.7821, lng: -65.4232 },
  'San Juan': { lat: -30.8653, lng: -68.8895 },
  'San Luis': { lat: -34.0, lng: -66.0 },
  'Santa Cruz': { lat: -48.65, lng: -69.7 },
  'Santa Fe': { lat: -30.7, lng: -60.7 },
  'Santiago del Estero': { lat: -27.7951, lng: -64.2615 },
  'Tierra del Fuego': { lat: -54.0, lng: -68.0 },
  Tucumán: { lat: -26.8083, lng: -65.2176 },
  Uruguay: { lat: -34.9011, lng: -56.1645 },
  'Hong Kong': { lat: 22.3193, lng: 114.1694 },
};
const PROVINCIA_ALIASES = {
  pba: 'Buenos Aires',
  bsas: 'Buenos Aires',
  'bs as': 'Buenos Aires',
  'capital federal': 'CABA',
  'ciudad de buenos aires': 'CABA',
  'ciudad autonoma de buenos aires': 'CABA',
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
};

const PARTIDOS_POR_ZONA = {
  'Zona Oeste Buenos Aires': ['La Matanza','Morón','Ituzaingó','Hurlingham','Tres de Febrero','Merlo','Moreno','General Rodríguez','Marcos Paz','Luján','Mercedes'],
  'Zona Norte Buenos Aires': ['Vicente López','San Isidro','San Fernando','Tigre','General San Martín','San Martín','Malvinas Argentinas','José C. Paz','San Miguel','Pilar','Escobar','Campana','Zárate'],
  'Zona Sur Buenos Aires': ['Avellaneda','Lanús','Lanus','Lomas de Zamora','Quilmes','Berazategui','Florencio Varela','Almirante Brown','Esteban Echeverría','Esteban Echeverria','Ezeiza','Presidente Perón','Presidente Peron','San Vicente','Cañuelas','La Plata','Berisso','Ensenada','Brandsen','Magdalena'],
};

// ============================================================
//  Utils
// ============================================================
function normalize(s) {
  if (s == null) return '';
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

const PROV_IDX = new Map();
for (const k of Object.keys(PROVINCIAS)) PROV_IDX.set(normalize(k), PROVINCIAS[k]);
for (const k of Object.keys(PROVINCIA_ALIASES)) {
  const t = PROVINCIA_ALIASES[k];
  if (PROVINCIAS[t]) PROV_IDX.set(normalize(k), PROVINCIAS[t]);
}
const PART_IDX = new Map();
for (const k of Object.keys(PARTIDOS)) PART_IDX.set(normalize(k), PARTIDOS[k]);

const ES_CABA = (p) => {
  const n = normalize(p);
  return ['caba','ciudad autonoma de buenos aires','ciudad de buenos aires','capital federal'].includes(n);
};
const ES_PBA = (p) => {
  const n = normalize(p);
  return n === 'buenos aires' || n === 'provincia de buenos aires';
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
  return { dLat: (dist * Math.cos(angle)) / 111000, dLng: (dist * Math.sin(angle)) / 111000 };
}

// ============================================================
//  Cache persistente
// ============================================================
fs.mkdirSync(CACHE_DIR, { recursive: true });
let cache = {};
try {
  cache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf-8'));
} catch {
  cache = {};
}
let dirty = false;
let lastSave = Date.now();
function saveCacheIfDue(force = false) {
  if (!dirty) return;
  if (!force && Date.now() - lastSave < 5000) return;
  fs.writeFileSync(CACHE_FILE, JSON.stringify(cache));
  dirty = false;
  lastSave = Date.now();
}

// ============================================================
//  Nominatim con rate limit
// ============================================================
const RATE_MS = 1100;
let nextAt = 0;
async function nominatim(query) {
  const wait = Math.max(0, nextAt - Date.now());
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  nextAt = Date.now() + RATE_MS;
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q', query);
  url.searchParams.set('format', 'json');
  url.searchParams.set('limit', '3');
  url.searchParams.set('accept-language', 'es');
  try {
    const r = await fetch(url.toString(), {
      headers: {
        'User-Agent': 'mapa-clientes-build-report/0.1',
        'Accept-Language': 'es',
      },
    });
    if (!r.ok) {
      console.warn(`  ! HTTP ${r.status} en "${query}"`);
      return [];
    }
    return await r.json();
  } catch (err) {
    console.warn(`  ! fetch error en "${query}": ${err.message}`);
    return [];
  }
}

async function resolveQuery(query) {
  const key = normalize(query);
  if (cache[key] !== undefined) return cache[key];
  const data = await nominatim(query);
  let result = null;
  if (data && data.length > 0) {
    const first = data[0];
    const tipo = first.type ?? '';
    const claseTipo = first.class ?? '';
    const precise =
      tipo === 'house' ||
      tipo === 'building' ||
      claseTipo === 'building' ||
      tipo === 'residential' ||
      data.length === 1;
    result = {
      lat: parseFloat(first.lat),
      lng: parseFloat(first.lon),
      precise,
    };
  }
  cache[key] = result;
  dirty = true;
  saveCacheIfDue();
  return result;
}

// ============================================================
//  Geocoding por cliente (chain completo)
// ============================================================
async function geocodeCliente(c) {
  if (c.latitud !== undefined && c.longitud !== undefined) {
    return { ...c, estado_geocode: 'manual' };
  }

  const niveles = [];
  if (c.direccion) {
    niveles.push({
      kind: 'direccion',
      q: [c.direccion, c.localidad, c.partido, c.provincia, 'Argentina'].filter(Boolean).join(', '),
      estadoOk: 'encontrado',
      jitterM: 0,
    });
  }
  if (c.localidad) {
    niveles.push({
      kind: 'localidad',
      q: [c.localidad, c.partido, c.provincia, 'Argentina'].filter(Boolean).join(', '),
      estadoOk: 'aproximado_localidad',
      jitterM: 400,
    });
  }
  if (c.partido) {
    niveles.push({
      kind: 'partido',
      q: [c.partido, c.provincia, 'Argentina'].filter(Boolean).join(', '),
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

  for (const n of niveles) {
    let coords = await resolveQuery(n.q);
    if (!coords) {
      if (n.kind === 'partido' && c.partido) {
        const cen = PART_IDX.get(normalize(c.partido));
        if (cen) coords = { lat: cen.lat, lng: cen.lng, precise: false };
      } else if (n.kind === 'provincia' && c.provincia) {
        const cen = PROV_IDX.get(normalize(c.provincia));
        if (cen) coords = { lat: cen.lat, lng: cen.lng, precise: false };
      } else if (n.kind === 'localidad' && c.localidad) {
        const cen = PART_IDX.get(normalize(c.localidad));
        if (cen) coords = { lat: cen.lat, lng: cen.lng, precise: false };
      }
    }
    if (!coords) continue;

    let lat = coords.lat;
    let lng = coords.lng;
    if (n.jitterM > 0) {
      const j = jitter(c.id_cliente, n.jitterM);
      lat += j.dLat;
      lng += j.dLng;
    }
    let estado = n.estadoOk;
    if (estado === 'encontrado' && !coords.precise) estado = 'dudoso';
    return { ...c, latitud: lat, longitud: lng, estado_geocode: estado };
  }

  return { ...c, estado_geocode: 'no_encontrado' };
}

// ============================================================
//  Main
// ============================================================
function toCliente(row) {
  const v = (x) => (x == null || String(x).trim() === '' ? undefined : String(x).trim());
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

function generarReporteXlsx(clientes) {
  const wb = XLSX.utils.book_new();

  const estados = ['encontrado','dudoso','aproximado_localidad','aproximado_partido','aproximado_provincia','no_encontrado','manual'];
  const etiquetas = {
    encontrado: 'Dirección exacta',
    dudoso: 'Dirección dudosa',
    aproximado_localidad: 'Aprox. por localidad (~400m)',
    aproximado_partido: 'Aprox. por partido (~3km)',
    aproximado_provincia: 'Aprox. por provincia (~30km)',
    no_encontrado: 'Sin ubicar',
    manual: 'Coordenadas manuales (en archivo)',
  };
  const counts = Object.fromEntries(estados.map((e) => [e, 0]));
  for (const c of clientes) counts[c.estado_geocode] = (counts[c.estado_geocode] ?? 0) + 1;

  // Hoja "Resumen"
  const resumen = [['Estado de geocoding','Etiqueta','Cantidad','% del total']];
  for (const e of estados) {
    const pct = clientes.length ? ((counts[e] / clientes.length) * 100).toFixed(1) : '0.0';
    resumen.push([e, etiquetas[e], counts[e], `${pct}%`]);
  }
  resumen.push(['', 'TOTAL', clientes.length, '100.0%']);
  const wsResumen = XLSX.utils.aoa_to_sheet(resumen);
  wsResumen['!cols'] = [{ wch: 26 }, { wch: 36 }, { wch: 10 }, { wch: 10 }];
  XLSX.utils.book_append_sheet(wb, wsResumen, 'Resumen');

  const cols = ['id_cliente','nombre_cliente','direccion','localidad','partido','provincia','codigo_postal','vendedor','telefono','email','zona','estado_geocode','latitud','longitud'];

  // Hoja "Todos"
  const todos = clientes.map((c) => cols.map((k) => c[k] ?? ''));
  todos.unshift(cols);
  const wsTodos = XLSX.utils.aoa_to_sheet(todos);
  XLSX.utils.book_append_sheet(wb, wsTodos, 'Todos');

  // Hoja por estado
  const labelToSheet = {
    encontrado: 'Exactos',
    dudoso: 'Dudosos',
    aproximado_localidad: 'Aprox Localidad',
    aproximado_partido: 'Aprox Partido',
    aproximado_provincia: 'Aprox Provincia',
    no_encontrado: 'Sin ubicar',
    manual: 'Manual',
  };
  for (const e of estados) {
    const lista = clientes.filter((c) => c.estado_geocode === e);
    if (lista.length === 0) continue;
    const rows = lista.map((c) => cols.map((k) => c[k] ?? ''));
    rows.unshift(cols);
    const ws = XLSX.utils.aoa_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, labelToSheet[e]);
  }

  XLSX.writeFile(wb, OUT_XLSX);
}

async function main() {
  console.log('Leyendo', INPUT);
  const buf = fs.readFileSync(INPUT);
  const wb = XLSX.read(buf, { type: 'buffer' });
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
  console.log(`Filas: ${rows.length}`);
  console.log(`Cache existente: ${Object.keys(cache).length} entradas`);

  const clientes = rows.map(toCliente);
  const out = [];
  const stats = { encontrado:0, dudoso:0, aproximado_localidad:0, aproximado_partido:0, aproximado_provincia:0, no_encontrado:0, manual:0 };
  const t0 = Date.now();
  let lastReport = 0;

  for (let i = 0; i < clientes.length; i++) {
    const c = clientes[i];
    const result = await geocodeCliente(c);
    result.zona = asignarZona(result);
    out.push(result);
    stats[result.estado_geocode]++;
    if (Date.now() - lastReport > 5000 || i === clientes.length - 1) {
      const elapsed = ((Date.now() - t0) / 1000).toFixed(0);
      const eta = i < clientes.length - 1
        ? (((Date.now() - t0) / (i + 1)) * (clientes.length - i - 1) / 1000).toFixed(0)
        : 0;
      console.log(
        `${i + 1}/${clientes.length}  exact:${stats.encontrado} dud:${stats.dudoso} loc:${stats.aproximado_localidad} ` +
          `part:${stats.aproximado_partido} prov:${stats.aproximado_provincia} noenc:${stats.no_encontrado}  ` +
          `[${elapsed}s · ETA ${eta}s]`
      );
      lastReport = Date.now();
      saveCacheIfDue(true);
    }
  }

  saveCacheIfDue(true);

  fs.writeFileSync(OUT_JSON, JSON.stringify(out));
  generarReporteXlsx(out);
  console.log('\n=== RESUMEN ===');
  console.log(stats);
  console.log('\nClientes JSON:', OUT_JSON, `(${(fs.statSync(OUT_JSON).size/1024).toFixed(1)} KB)`);
  console.log('Reporte XLSX:', OUT_XLSX, `(${(fs.statSync(OUT_XLSX).size/1024).toFixed(1)} KB)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
