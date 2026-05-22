import type { ZonaComercial } from '../types';
import { PARTIDOS_POR_ZONA } from '../config/zonas';
import { nominatimFetch } from './nominatim';

const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org';
const CACHE_KEY = 'boundary-cache-v1';

type Geom = GeoJSON.Polygon | GeoJSON.MultiPolygon;

interface CacheEntry {
  geom: Geom | null; // null = no se encontró polígono
  display_name?: string;
  ts: number;
}

type Cache = Record<string, CacheEntry>;

function loadCache(): Cache {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as Cache) : {};
  } catch {
    return {};
  }
}

function saveCache(c: Cache) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(c));
  } catch {
    // quota; ignoramos
  }
}

export function clearBoundaryCache() {
  localStorage.removeItem(CACHE_KEY);
}

function key(query: string) {
  return query.toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Pide a Nominatim el polígono administrativo correspondiente a `query`.
 * Devuelve null si no encuentra polígono (p. ej. la entidad existe pero es un punto).
 */
export async function fetchBoundary(query: string): Promise<{ geom: Geom; display_name?: string } | null> {
  if (!query.trim()) return null;
  const k = key(query);
  const cache = loadCache();
  if (k in cache) {
    const e = cache[k];
    return e.geom ? { geom: e.geom, display_name: e.display_name } : null;
  }

  const url = new URL(`${NOMINATIM_BASE}/search`);
  url.searchParams.set('q', query);
  url.searchParams.set('format', 'json');
  url.searchParams.set('polygon_geojson', '1');
  url.searchParams.set('limit', '3');
  url.searchParams.set('countrycodes', 'ar');
  url.searchParams.set('accept-language', 'es');

  try {
    const resp = await nominatimFetch(url.toString());
    if (!resp.ok) throw new Error(`Nominatim ${resp.status}`);
    const data = (await resp.json()) as Array<{ geojson?: GeoJSON.Geometry; display_name?: string }>;
    // Buscar el primer resultado que tenga Polygon o MultiPolygon
    const hit = data.find((d) => d.geojson && (d.geojson.type === 'Polygon' || d.geojson.type === 'MultiPolygon'));
    if (!hit) {
      cache[k] = { geom: null, ts: Date.now() };
      saveCache(cache);
      return null;
    }
    const geom = hit.geojson as Geom;
    cache[k] = { geom, display_name: hit.display_name, ts: Date.now() };
    saveCache(cache);
    return { geom, display_name: hit.display_name };
  } catch (err) {
    console.warn('fetchBoundary error', err);
    return null;
  }
}

/**
 * Polígono de una localidad/barrio dentro de Argentina.
 * Probamos varias formulaciones para mejorar el hit-rate (CABA usa "barrio").
 */
export async function fetchLocalidadBoundary(localidad: string, contexto?: { partido?: string; provincia?: string }) {
  const queries = [
    [localidad, contexto?.partido, contexto?.provincia, 'Argentina'].filter(Boolean).join(', '),
    [localidad, contexto?.provincia, 'Argentina'].filter(Boolean).join(', '),
    `${localidad}, Argentina`,
  ];
  for (const q of queries) {
    const r = await fetchBoundary(q);
    if (r) return r;
  }
  return null;
}

/**
 * Polígono de un partido/municipio bonaerense.
 */
export async function fetchPartidoBoundary(partido: string, provincia?: string) {
  const prov = provincia || 'Buenos Aires';
  const queries = [
    `Partido de ${partido}, ${prov}, Argentina`,
    `${partido} Partido, ${prov}, Argentina`,
    `${partido}, ${prov}, Argentina`,
  ];
  for (const q of queries) {
    const r = await fetchBoundary(q);
    if (r) return r;
  }
  return null;
}

/**
 * Polígono de una provincia argentina.
 */
export async function fetchProvinciaBoundary(provincia: string) {
  const queries = [
    `Provincia de ${provincia}, Argentina`,
    `${provincia}, Argentina`,
  ];
  for (const q of queries) {
    const r = await fetchBoundary(q);
    if (r) return r;
  }
  return null;
}

export interface ZonaBoundaryProgress {
  done: number;
  total: number;
  partido: string;
}

export interface ZonaBoundaryResult {
  features: GeoJSON.Feature[];
  /** Partidos para los que no encontramos polígono. */
  missing: string[];
  /** True si la zona no tiene representación geográfica (Interior BA, Resto AR, Sin clasificar). */
  unsupported: boolean;
}

/**
 * Devuelve los polígonos de una zona comercial.
 * - GBA Norte/Sur/Oeste: un Feature por partido.
 * - CABA: un único Feature (Ciudad Autónoma).
 * - Interior BA / Resto AR / Sin clasificar: unsupported=true, sin polígonos.
 */
export async function fetchZonaBoundaries(
  zona: ZonaComercial,
  onProgress?: (p: ZonaBoundaryProgress) => void
): Promise<ZonaBoundaryResult> {
  if (zona === 'CABA') {
    const r = await fetchBoundary('Ciudad Autónoma de Buenos Aires, Argentina');
    if (!r) return { features: [], missing: ['CABA'], unsupported: false };
    return {
      features: [
        {
          type: 'Feature',
          properties: { name: 'CABA', zona },
          geometry: r.geom,
        },
      ],
      missing: [],
      unsupported: false,
    };
  }

  if (zona === 'Interior Buenos Aires' || zona === 'Resto de Argentina' || zona === 'Sin clasificar') {
    return { features: [], missing: [], unsupported: true };
  }

  const partidos = PARTIDOS_POR_ZONA[zona];
  // Quitar duplicados con/sin tilde (ya están en config para tolerar variaciones)
  const seen = new Set<string>();
  const unicos = partidos.filter((p) => {
    const k = p.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  const features: GeoJSON.Feature[] = [];
  const missing: string[] = [];

  for (let i = 0; i < unicos.length; i++) {
    const partido = unicos[i];
    onProgress?.({ done: i, total: unicos.length, partido });
    const r = await fetchPartidoBoundary(partido);
    if (r) {
      features.push({
        type: 'Feature',
        properties: { name: partido, zona },
        geometry: r.geom,
      });
    } else {
      missing.push(partido);
    }
    onProgress?.({ done: i + 1, total: unicos.length, partido });
  }

  return { features, missing, unsupported: false };
}
