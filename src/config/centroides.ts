import { normalize } from '../utils/strings';

/**
 * Centroides aproximados (red de seguridad si Nominatim no responde o no
 * encuentra el polígono). Los valores son centros geográficos a ojímetro,
 * suficientes para "ubicar aproximadamente" un cliente y poder demostrar
 * cobertura. Mejorar con datos oficiales del IGN cuando haga falta.
 */

export interface Centroide {
  lat: number;
  lng: number;
}

const PROVINCIAS: Record<string, Centroide> = {
  'Buenos Aires': { lat: -36.6769, lng: -60.5588 },
  'CABA': { lat: -34.6037, lng: -58.3816 },
  'Catamarca': { lat: -27.3361, lng: -67.0192 },
  'Chaco': { lat: -26.4133, lng: -60.3814 },
  'Chubut': { lat: -43.7886, lng: -68.5266 },
  'Córdoba': { lat: -31.7128, lng: -64.4419 },
  'Corrientes': { lat: -28.7409, lng: -57.7989 },
  'Entre Ríos': { lat: -32.0588, lng: -59.2014 },
  'Formosa': { lat: -25.0500, lng: -59.6500 },
  'Jujuy': { lat: -23.3147, lng: -65.7681 },
  'La Pampa': { lat: -37.1316, lng: -65.4385 },
  'La Rioja': { lat: -29.6896, lng: -67.1378 },
  'Mendoza': { lat: -34.6533, lng: -68.5363 },
  'Misiones': { lat: -26.9784, lng: -54.5500 },
  'Neuquén': { lat: -38.6443, lng: -70.0741 },
  'Río Negro': { lat: -40.4051, lng: -67.2293 },
  'Salta': { lat: -24.7821, lng: -65.4232 },
  'San Juan': { lat: -30.8653, lng: -68.8895 },
  'San Luis': { lat: -34.0000, lng: -66.0000 },
  'Santa Cruz': { lat: -48.6500, lng: -69.7000 },
  'Santa Fe': { lat: -30.7000, lng: -60.7000 },
  'Santiago del Estero': { lat: -27.7951, lng: -64.2615 },
  'Tierra del Fuego': { lat: -54.0000, lng: -68.0000 },
  'Tucumán': { lat: -26.8083, lng: -65.2176 },
};

const PROVINCIA_ALIASES: Record<string, string> = {
  'pba': 'Buenos Aires',
  'bs as': 'Buenos Aires',
  'bsas': 'Buenos Aires',
  'provincia de buenos aires': 'Buenos Aires',
  'prov de buenos aires': 'Buenos Aires',
  'pcia de buenos aires': 'Buenos Aires',
  'capital federal': 'CABA',
  'ciudad de buenos aires': 'CABA',
  'ciudad autonoma de buenos aires': 'CABA',
  'ciudad autónoma de buenos aires': 'CABA',
  'cordoba': 'Córdoba',
  'entre rios': 'Entre Ríos',
  'jujuy': 'Jujuy',
  'neuquen': 'Neuquén',
  'rio negro': 'Río Negro',
  'tucuman': 'Tucumán',
};

const PARTIDOS: Record<string, Centroide> = {
  // Zona Oeste
  'La Matanza': { lat: -34.7700, lng: -58.6200 },
  'Morón': { lat: -34.6534, lng: -58.6198 },
  'Ituzaingó': { lat: -34.6562, lng: -58.6705 },
  'Hurlingham': { lat: -34.5876, lng: -58.6395 },
  'Tres de Febrero': { lat: -34.5990, lng: -58.5654 },
  'Merlo': { lat: -34.6651, lng: -58.7280 },
  'Moreno': { lat: -34.6517, lng: -58.7886 },
  'General Rodríguez': { lat: -34.6094, lng: -58.9489 },
  'Marcos Paz': { lat: -34.7780, lng: -58.8324 },
  'General Las Heras': { lat: -34.9237, lng: -58.9402 },
  'Luján': { lat: -34.5703, lng: -59.1058 },
  'Mercedes': { lat: -34.6533, lng: -59.4317 },
  'Navarro': { lat: -35.0014, lng: -59.2747 },
  // Zona Norte
  'Vicente López': { lat: -34.5350, lng: -58.4733 },
  'San Isidro': { lat: -34.4719, lng: -58.5283 },
  'San Fernando': { lat: -34.4429, lng: -58.5594 },
  'Tigre': { lat: -34.4264, lng: -58.5796 },
  'General San Martín': { lat: -34.5731, lng: -58.5443 },
  'San Martín': { lat: -34.5731, lng: -58.5443 },
  'Malvinas Argentinas': { lat: -34.5236, lng: -58.7066 },
  'José C. Paz': { lat: -34.5160, lng: -58.7541 },
  'San Miguel': { lat: -34.5435, lng: -58.7128 },
  'Pilar': { lat: -34.4583, lng: -58.9117 },
  'Escobar': { lat: -34.3486, lng: -58.7900 },
  'Campana': { lat: -34.1639, lng: -58.9591 },
  'Zárate': { lat: -34.0966, lng: -59.0289 },
  'Exaltación de la Cruz': { lat: -34.2980, lng: -59.1467 },
  // Zona Sur
  'Avellaneda': { lat: -34.6606, lng: -58.3675 },
  'Lanús': { lat: -34.7042, lng: -58.3899 },
  'Lomas de Zamora': { lat: -34.7625, lng: -58.4060 },
  'Quilmes': { lat: -34.7203, lng: -58.2540 },
  'Berazategui': { lat: -34.7637, lng: -58.2120 },
  'Florencio Varela': { lat: -34.8233, lng: -58.2766 },
  'Almirante Brown': { lat: -34.8211, lng: -58.3877 },
  'Esteban Echeverría': { lat: -34.8458, lng: -58.4823 },
  'Ezeiza': { lat: -34.8358, lng: -58.5230 },
  'Presidente Perón': { lat: -34.9050, lng: -58.4090 },
  'San Vicente': { lat: -35.0214, lng: -58.4231 },
  'Cañuelas': { lat: -35.0521, lng: -58.7587 },
  'La Plata': { lat: -34.9215, lng: -57.9545 },
  'Berisso': { lat: -34.8728, lng: -57.8806 },
  'Ensenada': { lat: -34.8631, lng: -57.9143 },
  'Brandsen': { lat: -35.1697, lng: -58.2333 },
  'Magdalena': { lat: -35.0826, lng: -57.5236 },
  // Algunas localidades grandes del interior (útiles como fallback de localidad también)
  'Mar del Plata': { lat: -38.0023, lng: -57.5575 },
  'General Pueyrredón': { lat: -38.0055, lng: -57.5426 },
  'General Pueyrredon': { lat: -38.0055, lng: -57.5426 },
  'Bahía Blanca': { lat: -38.7196, lng: -62.2724 },
  'Bahia Blanca': { lat: -38.7196, lng: -62.2724 },
  'Tandil': { lat: -37.3217, lng: -59.1332 },
  'Olavarría': { lat: -36.8930, lng: -60.3220 },
  'Olavarria': { lat: -36.8930, lng: -60.3220 },
  'Pergamino': { lat: -33.8939, lng: -60.5760 },
  'San Nicolás': { lat: -33.3275, lng: -60.2126 },
  'San Nicolas': { lat: -33.3275, lng: -60.2126 },
  'Junín': { lat: -34.5894, lng: -60.9484 },
  'Junin': { lat: -34.5894, lng: -60.9484 },
  'Necochea': { lat: -38.5546, lng: -58.7367 },
  'Azul': { lat: -36.7769, lng: -59.8589 },
};

// Índices normalizados para búsqueda case/tilde-insensitive
const PROV_IDX = new Map<string, Centroide>();
for (const k of Object.keys(PROVINCIAS)) PROV_IDX.set(normalize(k), PROVINCIAS[k]);
for (const k of Object.keys(PROVINCIA_ALIASES)) {
  const t = PROVINCIA_ALIASES[k];
  if (PROVINCIAS[t]) PROV_IDX.set(normalize(k), PROVINCIAS[t]);
}

const PARTIDO_IDX = new Map<string, Centroide>();
for (const k of Object.keys(PARTIDOS)) PARTIDO_IDX.set(normalize(k), PARTIDOS[k]);

export function lookupProvinciaCentroide(name: string | undefined | null): Centroide | null {
  if (!name) return null;
  return PROV_IDX.get(normalize(name)) ?? null;
}

export function lookupPartidoCentroide(name: string | undefined | null): Centroide | null {
  if (!name) return null;
  return PARTIDO_IDX.get(normalize(name)) ?? null;
}

/**
 * Centroide de Argentina (fallback absoluto si no tenemos ningún dato útil).
 */
export const ARGENTINA_CENTROIDE: Centroide = { lat: -38.4, lng: -63.6 };
