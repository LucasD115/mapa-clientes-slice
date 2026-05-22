import type { ZonaComercial } from '../types';

/**
 * Configuración de zonas comerciales.
 * Editar libremente para reasignar partidos a otras zonas.
 * El matching contra `partido` y `provincia` es case-insensitive y tolera
 * tildes/espacios (ver normalize() en utils/zonas.ts).
 */

export const ZONAS: ZonaComercial[] = [
  'Zona Oeste Buenos Aires',
  'Zona Norte Buenos Aires',
  'Zona Sur Buenos Aires',
  'CABA',
  'Interior Buenos Aires',
  'Resto de Argentina',
  'Sin clasificar',
];

export const COLORES_ZONA: Record<ZonaComercial, string> = {
  'Zona Oeste Buenos Aires': '#2563eb',
  'Zona Norte Buenos Aires': '#16a34a',
  'Zona Sur Buenos Aires': '#dc2626',
  CABA: '#9333ea',
  'Interior Buenos Aires': '#ea580c',
  'Resto de Argentina': '#64748b',
  'Sin clasificar': '#94a3b8',
};

export const CLASE_CSS_ZONA: Record<ZonaComercial, string> = {
  'Zona Oeste Buenos Aires': 'zona-oeste',
  'Zona Norte Buenos Aires': 'zona-norte',
  'Zona Sur Buenos Aires': 'zona-sur',
  CABA: 'zona-caba',
  'Interior Buenos Aires': 'zona-interior',
  'Resto de Argentina': 'zona-resto',
  'Sin clasificar': 'zona-desconocida',
};

/**
 * Partidos del Gran Buenos Aires agrupados por zona comercial.
 * Fuente: agrupación comercial habitual (no oficial INDEC).
 */
export const PARTIDOS_POR_ZONA: Record<Exclude<ZonaComercial, 'CABA' | 'Interior Buenos Aires' | 'Resto de Argentina' | 'Sin clasificar'>, string[]> = {
  'Zona Oeste Buenos Aires': [
    'La Matanza',
    'Morón',
    'Moron',
    'Ituzaingó',
    'Ituzaingo',
    'Hurlingham',
    'Tres de Febrero',
    'Merlo',
    'Moreno',
    'General Rodríguez',
    'General Rodriguez',
    'Marcos Paz',
    'Las Heras',
    'General Las Heras',
    'Luján',
    'Lujan',
    'Mercedes',
    'Navarro',
  ],
  'Zona Norte Buenos Aires': [
    'Vicente López',
    'Vicente Lopez',
    'San Isidro',
    'San Fernando',
    'Tigre',
    'San Martín',
    'San Martin',
    'General San Martín',
    'General San Martin',
    'Malvinas Argentinas',
    'José C. Paz',
    'Jose C. Paz',
    'San Miguel',
    'Pilar',
    'Escobar',
    'Campana',
    'Zárate',
    'Zarate',
    'Exaltación de la Cruz',
    'Exaltacion de la Cruz',
  ],
  'Zona Sur Buenos Aires': [
    'Avellaneda',
    'Lanús',
    'Lanus',
    'Lomas de Zamora',
    'Quilmes',
    'Berazategui',
    'Florencio Varela',
    'Almirante Brown',
    'Esteban Echeverría',
    'Esteban Echeverria',
    'Ezeiza',
    'Presidente Perón',
    'Presidente Peron',
    'San Vicente',
    'Cañuelas',
    'Canuelas',
    'La Plata',
    'Berisso',
    'Ensenada',
    'Brandsen',
    'Magdalena',
  ],
};

/**
 * Provincias argentinas (para detectar "Resto de Argentina" e "Interior BA").
 */
export const PROVINCIAS_ARGENTINA = [
  'Buenos Aires',
  'Catamarca',
  'Chaco',
  'Chubut',
  'Ciudad Autónoma de Buenos Aires',
  'CABA',
  'Córdoba',
  'Corrientes',
  'Entre Ríos',
  'Formosa',
  'Jujuy',
  'La Pampa',
  'La Rioja',
  'Mendoza',
  'Misiones',
  'Neuquén',
  'Río Negro',
  'Salta',
  'San Juan',
  'San Luis',
  'Santa Cruz',
  'Santa Fe',
  'Santiago del Estero',
  'Tierra del Fuego',
  'Tucumán',
];
