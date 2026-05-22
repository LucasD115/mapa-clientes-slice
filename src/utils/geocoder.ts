import type { Cliente, EstadoGeocode, NominatimResult } from '../types';
import { nominatimFetch } from './nominatim';
import { lookupPartidoCentroide, lookupProvinciaCentroide } from '../config/centroides';

const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org';
const CACHE_KEY = 'geocode-cache-v1';

interface CacheEntry {
  /** Si lat/lng son null → la query no devolvió resultados. */
  lat: number | null;
  lng: number | null;
  precise: boolean;
  display_name?: string;
  ts: number;
}

type Cache = Record<string, CacheEntry>;

// ---- Cache memoizado en memoria + flush diferido a localStorage ----
let _cacheMemo: Cache | null = null;
let _flushHandle: number | null = null;

function readCacheFromStorage(): Cache {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, any>;
    const out: Cache = {};
    for (const k of Object.keys(parsed)) {
      const e = parsed[k];
      if (e && 'precise' in e) {
        out[k] = e as CacheEntry;
      } else if (e) {
        // Backward-compat con entries v1 antiguas (tenían `estado`).
        out[k] = {
          lat: e.estado === 'no_encontrado' ? null : e.lat,
          lng: e.estado === 'no_encontrado' ? null : e.lng,
          precise: e.estado === 'encontrado',
          display_name: e.display_name,
          ts: e.ts,
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

function getCache(): Cache {
  if (_cacheMemo) return _cacheMemo;
  _cacheMemo = readCacheFromStorage();
  return _cacheMemo;
}

function scheduleFlush() {
  if (_flushHandle !== null) return;
  _flushHandle = window.setTimeout(() => {
    _flushHandle = null;
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(_cacheMemo ?? {}));
    } catch {
      // quota
    }
  }, 2000);
}

export function clearGeocodeCache() {
  _cacheMemo = {};
  localStorage.removeItem(CACHE_KEY);
}

function cacheKey(q: string) {
  return q.toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Búsqueda libre priorizada a Argentina. La usa el autocompletado del sidebar.
 */
export async function searchGeographic(query: string, limit = 5): Promise<NominatimResult[]> {
  if (!query.trim()) return [];
  const url = new URL(`${NOMINATIM_BASE}/search`);
  url.searchParams.set('q', query);
  url.searchParams.set('format', 'json');
  url.searchParams.set('addressdetails', '1');
  url.searchParams.set('limit', String(limit));
  url.searchParams.set('countrycodes', 'ar');
  url.searchParams.set('accept-language', 'es');
  const resp = await nominatimFetch(url.toString());
  if (!resp.ok) throw new Error(`Nominatim ${resp.status}`);
  return (await resp.json()) as NominatimResult[];
}

/**
 * Resuelve un query a coords usando el cache. null si Nominatim no devolvió nada.
 * Caches negative results to avoid re-querying.
 */
async function resolveQuery(query: string): Promise<{ lat: number; lng: number; precise: boolean } | null> {
  if (!query.trim()) return null;
  const key = cacheKey(query);
  const cache = getCache();
  if (key in cache) {
    const e = cache[key];
    if (e.lat === null || e.lng === null) return null;
    return { lat: e.lat, lng: e.lng, precise: e.precise };
  }
  try {
    const results = await searchGeographic(query, 5);
    if (results.length === 0) {
      cache[key] = { lat: null, lng: null, precise: false, ts: Date.now() };
      scheduleFlush();
      return null;
    }
    const first = results[0];
    const lat = parseFloat(first.lat);
    const lng = parseFloat(first.lon);
    const tipo = first.type ?? '';
    const claseTipo = first.class ?? '';
    const precise =
      tipo === 'house' ||
      tipo === 'building' ||
      claseTipo === 'building' ||
      tipo === 'residential' ||
      results.length === 1;
    cache[key] = { lat, lng, precise, display_name: first.display_name, ts: Date.now() };
    scheduleFlush();
    return { lat, lng, precise };
  } catch (err) {
    // Errores de red / CORS / rate-limit: NO cacheamos como negativo
    // para que un retry pueda funcionar más tarde.
    console.warn('resolveQuery error', err);
    return null;
  }
}

/**
 * Offset pseudo-aleatorio determinístico (~uniforme dentro de un círculo de
 * radio `radiusMeters`). Seed estable por cliente → mismo pin entre re-runs.
 */
function jitter(seed: string, radiusMeters: number): { dLat: number; dLng: number } {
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

type Nivel = {
  q: string;
  estadoOk: EstadoGeocode;
  jitterM: number;
  kind: 'direccion' | 'localidad' | 'partido' | 'provincia';
};

function armarNiveles(c: Cliente): Nivel[] {
  const niveles: Nivel[] = [];

  // Nivel 1 — dirección. Incluimos siempre que haya `direccion`, aunque no
  // tenga localidad/partido/provincia (caso del usuario con archivos crudos).
  if (c.direccion) {
    const partes = [c.direccion, c.localidad, c.partido, c.provincia, 'Argentina'].filter(Boolean);
    niveles.push({
      q: partes.join(', '),
      estadoOk: 'encontrado',
      jitterM: 0,
      kind: 'direccion',
    });
  }
  // Nivel 2 — localidad
  if (c.localidad) {
    const partes = [c.localidad, c.partido, c.provincia, 'Argentina'].filter(Boolean);
    niveles.push({
      q: partes.join(', '),
      estadoOk: 'aproximado_localidad',
      jitterM: 400,
      kind: 'localidad',
    });
  }
  // Nivel 3 — partido
  if (c.partido) {
    const partes = [c.partido, c.provincia, 'Argentina'].filter(Boolean);
    niveles.push({
      q: partes.join(', '),
      estadoOk: 'aproximado_partido',
      jitterM: 3000,
      kind: 'partido',
    });
  }
  // Nivel 4 — provincia
  if (c.provincia) {
    niveles.push({
      q: `${c.provincia}, Argentina`,
      estadoOk: 'aproximado_provincia',
      jitterM: 30000,
      kind: 'provincia',
    });
  }
  return niveles;
}

/**
 * Geocoding con cadena de fallback de 4 niveles:
 *   1. dirección + contexto → encontrado/dudoso (sin jitter)
 *   2. localidad + contexto → aproximado_localidad (~400m jitter)
 *   3. partido + contexto    → aproximado_partido (~3km jitter)
 *   4. provincia             → aproximado_provincia (~30km jitter)
 *
 * Para los niveles 3 y 4, si Nominatim falla (red / CORS / rate-limit) o no
 * encuentra nada, usamos un centroide hardcodeado como red de seguridad
 * (ver config/centroides.ts). Eso garantiza que cualquier cliente con al
 * menos partido o provincia conocidos termine con un pin en el mapa.
 */
export async function geocodeCliente(c: Cliente): Promise<Cliente> {
  if (c.latitud !== undefined && c.longitud !== undefined) return c;

  const niveles = armarNiveles(c);
  if (niveles.length === 0) {
    return { ...c, estado_geocode: 'no_encontrado' };
  }

  for (const nivel of niveles) {
    let coords: { lat: number; lng: number; precise: boolean } | null = await resolveQuery(nivel.q);

    // Red de seguridad: si Nominatim no resolvió pero tenemos centroide hardcodeado.
    if (!coords) {
      if (nivel.kind === 'partido' && c.partido) {
        const cen = lookupPartidoCentroide(c.partido);
        if (cen) coords = { lat: cen.lat, lng: cen.lng, precise: false };
      } else if (nivel.kind === 'provincia' && c.provincia) {
        const cen = lookupProvinciaCentroide(c.provincia);
        if (cen) coords = { lat: cen.lat, lng: cen.lng, precise: false };
      } else if (nivel.kind === 'localidad' && c.localidad) {
        // Algunas localidades grandes del interior están en la tabla de partidos
        // (ej. Mar del Plata, Bahía Blanca). Es un intento extra.
        const cen = lookupPartidoCentroide(c.localidad);
        if (cen) coords = { lat: cen.lat, lng: cen.lng, precise: false };
      }
    }

    if (!coords) continue;

    let lat = coords.lat;
    let lng = coords.lng;
    if (nivel.jitterM > 0) {
      const j = jitter(c.id_cliente, nivel.jitterM);
      lat += j.dLat;
      lng += j.dLng;
    }

    let estado: EstadoGeocode = nivel.estadoOk;
    if (estado === 'encontrado' && !coords.precise) estado = 'dudoso';

    return { ...c, latitud: lat, longitud: lng, estado_geocode: estado };
  }

  // Última red: si tiene partido pero no provincia y no resolvió antes
  if (c.partido) {
    const cen = lookupPartidoCentroide(c.partido);
    if (cen) {
      const j = jitter(c.id_cliente, 3000);
      return {
        ...c,
        latitud: cen.lat + j.dLat,
        longitud: cen.lng + j.dLng,
        estado_geocode: 'aproximado_partido',
      };
    }
  }

  return { ...c, estado_geocode: 'no_encontrado' };
}

/**
 * Geocodifica un batch respetando rate limit. Reporta progreso.
 */
export async function geocodeBatch(
  clientes: Cliente[],
  onProgress?: (done: number, total: number, cliente: Cliente) => void
): Promise<Cliente[]> {
  const out: Cliente[] = [];
  for (let i = 0; i < clientes.length; i++) {
    const c = clientes[i];
    const updated = await geocodeCliente(c);
    out.push(updated);
    onProgress?.(i + 1, clientes.length, updated);
  }
  // Flush final sincrónico para no perder el cache si el usuario cierra la pestaña
  if (_flushHandle !== null) {
    window.clearTimeout(_flushHandle);
    _flushHandle = null;
  }
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(_cacheMemo ?? {}));
  } catch {}
  return out;
}
