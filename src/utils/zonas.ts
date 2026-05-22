import type { Cliente, ZonaComercial } from '../types';
import { PARTIDOS_POR_ZONA } from '../config/zonas';
import { normalize } from './strings';

const PARTIDO_TO_ZONA = (() => {
  const map = new Map<string, ZonaComercial>();
  (Object.keys(PARTIDOS_POR_ZONA) as Array<keyof typeof PARTIDOS_POR_ZONA>).forEach((zona) => {
    PARTIDOS_POR_ZONA[zona].forEach((p) => {
      map.set(normalize(p), zona as ZonaComercial);
    });
  });
  return map;
})();

const ES_CABA = (provincia: string | undefined) => {
  const n = normalize(provincia);
  return (
    n === 'caba' ||
    n === 'ciudad autonoma de buenos aires' ||
    n === 'ciudad de buenos aires' ||
    n === 'capital federal'
  );
};

const ES_PBA = (provincia: string | undefined) => {
  const n = normalize(provincia);
  return n === 'buenos aires' || n === 'provincia de buenos aires' || n === 'pba';
};

/**
 * Asigna zona comercial al cliente según partido + provincia.
 * Reglas (en orden):
 *  1. Si provincia es CABA -> CABA.
 *  2. Si partido está en mapping de GBA -> esa zona.
 *  3. Si provincia es Buenos Aires (pero partido no es GBA) -> Interior Buenos Aires.
 *  4. Si hay provincia argentina distinta -> Resto de Argentina.
 *  5. Si no hay datos -> Sin clasificar.
 */
export function asignarZona(c: Pick<Cliente, 'partido' | 'provincia' | 'localidad'>): ZonaComercial {
  if (ES_CABA(c.provincia)) return 'CABA';

  // Match por partido
  const partidoZona = PARTIDO_TO_ZONA.get(normalize(c.partido));
  if (partidoZona) return partidoZona;

  // Algunos archivos no tienen partido pero sí localidad — probar localidad como partido
  const localidadZona = PARTIDO_TO_ZONA.get(normalize(c.localidad));
  if (localidadZona) return localidadZona;

  if (ES_PBA(c.provincia)) return 'Interior Buenos Aires';

  if (c.provincia && c.provincia.trim()) return 'Resto de Argentina';

  return 'Sin clasificar';
}
