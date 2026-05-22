#!/usr/bin/env node
/**
 * Pre-fetch de polígonos de las zonas comerciales del GBA + CABA contra
 * Nominatim. Guarda el resultado como `public/data/zonas.geojson` para que
 * la app lo levante instantáneo sin pegarle a Nominatim a cada usuario.
 *
 * Re-ejecutar si:
 *  - Se agregan/quitan partidos en src/config/zonas.ts
 *  - Se quiere refrescar datos desde OSM
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(__dirname, '..', 'public', 'data', 'zonas.geojson');

// Copiado de src/config/zonas.ts (mantener en sync si se edita allá)
const PARTIDOS_POR_ZONA = {
  'Zona Oeste Buenos Aires': [
    'La Matanza','Morón','Ituzaingó','Hurlingham','Tres de Febrero','Merlo',
    'Moreno','General Rodríguez','Marcos Paz','General Las Heras','Luján','Mercedes','Navarro',
  ],
  'Zona Norte Buenos Aires': [
    'Vicente López','San Isidro','San Fernando','Tigre','General San Martín',
    'Malvinas Argentinas','José C. Paz','San Miguel','Pilar','Escobar','Campana','Zárate','Exaltación de la Cruz',
  ],
  'Zona Sur Buenos Aires': [
    'Avellaneda','Lanús','Lomas de Zamora','Quilmes','Berazategui','Florencio Varela',
    'Almirante Brown','Esteban Echeverría','Ezeiza','Presidente Perón','San Vicente','Cañuelas',
    'La Plata','Berisso','Ensenada','Brandsen','Magdalena',
  ],
};
const CABA_NAME = 'Ciudad Autónoma de Buenos Aires, Argentina';

const RATE_MS = 1100;
let nextAt = 0;
async function nominatim(query) {
  const wait = Math.max(0, nextAt - Date.now());
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  nextAt = Date.now() + RATE_MS;
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q', query);
  url.searchParams.set('format', 'json');
  url.searchParams.set('polygon_geojson', '1');
  url.searchParams.set('limit', '3');
  url.searchParams.set('countrycodes', 'ar');
  url.searchParams.set('accept-language', 'es');
  const r = await fetch(url.toString(), {
    headers: {
      'User-Agent': 'mapa-clientes-preboundaries/0.1',
      'Accept-Language': 'es',
    },
  });
  if (!r.ok) throw new Error(`Nominatim ${r.status}`);
  return r.json();
}

async function fetchBoundary(query) {
  try {
    const data = await nominatim(query);
    const hit = data.find((d) => d.geojson && (d.geojson.type === 'Polygon' || d.geojson.type === 'MultiPolygon'));
    return hit?.geojson ?? null;
  } catch (err) {
    console.warn(`  ! ${query}: ${err.message}`);
    return null;
  }
}

async function fetchPartido(partido) {
  const tries = [
    `Partido de ${partido}, Buenos Aires, Argentina`,
    `${partido} Partido, Buenos Aires, Argentina`,
    `${partido}, Buenos Aires, Argentina`,
  ];
  for (const q of tries) {
    const g = await fetchBoundary(q);
    if (g) return g;
  }
  return null;
}

async function main() {
  const features = [];
  const missing = [];

  console.log('CABA...');
  const cabaGeom = await fetchBoundary(CABA_NAME);
  if (cabaGeom) {
    features.push({
      type: 'Feature',
      properties: { name: 'CABA', zona: 'CABA' },
      geometry: cabaGeom,
    });
    console.log('  ✓ CABA');
  } else {
    missing.push('CABA');
    console.log('  ✗ CABA');
  }

  for (const zona of Object.keys(PARTIDOS_POR_ZONA)) {
    console.log(`\n${zona}:`);
    // Dedupe (algunos partidos están con y sin tilde en la config)
    const partidos = Array.from(
      new Set(PARTIDOS_POR_ZONA[zona].map((p) => p.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()))
    ).map((norm) => PARTIDOS_POR_ZONA[zona].find((p) => p.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase() === norm));
    for (const partido of partidos) {
      const g = await fetchPartido(partido);
      if (g) {
        features.push({
          type: 'Feature',
          properties: { name: partido, zona },
          geometry: g,
        });
        console.log(`  ✓ ${partido}`);
      } else {
        missing.push(`${partido} (${zona})`);
        console.log(`  ✗ ${partido}`);
      }
    }
  }

  const fc = { type: 'FeatureCollection', features };
  fs.writeFileSync(OUT, JSON.stringify(fc));
  const sizeKB = (fs.statSync(OUT).size / 1024).toFixed(1);
  console.log(`\n=== RESUMEN ===`);
  console.log(`features: ${features.length}`);
  console.log(`faltantes: ${missing.length}`, missing);
  console.log(`archivo: ${OUT} (${sizeKB} KB)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
