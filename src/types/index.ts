export type EstadoGeocode =
  | 'pendiente'
  | 'encontrado'
  | 'dudoso'
  | 'aproximado_localidad'
  | 'aproximado_partido'
  | 'aproximado_provincia'
  | 'no_encontrado'
  | 'manual';

export function esAproximado(e: EstadoGeocode | undefined): boolean {
  return (
    e === 'aproximado_localidad' ||
    e === 'aproximado_partido' ||
    e === 'aproximado_provincia'
  );
}

export type ZonaComercial =
  | 'Zona Oeste Buenos Aires'
  | 'Zona Norte Buenos Aires'
  | 'Zona Sur Buenos Aires'
  | 'CABA'
  | 'Interior Buenos Aires'
  | 'Resto de Argentina'
  | 'Sin clasificar';

export interface Cliente {
  id_cliente: string;
  nombre_cliente: string;
  direccion?: string;
  localidad?: string;
  partido?: string;
  provincia?: string;
  codigo_postal?: string;
  vendedor?: string;
  telefono?: string;
  email?: string;
  observaciones?: string;
  latitud?: number;
  longitud?: number;
  zona?: ZonaComercial;
  estado_geocode: EstadoGeocode;
}

export interface FiltrosClientes {
  texto: string;
  vendedor: string;
  localidad: string;
  partido: string;
  provincia: string;
  zona: string;
}

export const FILTROS_INICIALES: FiltrosClientes = {
  texto: '',
  vendedor: '',
  localidad: '',
  partido: '',
  provincia: '',
  zona: '',
};

export interface BoundsLatLng {
  north: number;
  south: number;
  east: number;
  west: number;
}

export interface Highlight {
  lat: number;
  lng: number;
  /** Tipo de origen del highlight, para estilizar distinto. */
  tipo: 'busqueda' | 'cliente';
  /** Etiqueta a mostrar en el popup (dirección o nombre del cliente). */
  label: string;
  /** Sub-texto opcional debajo del label. */
  sublabel?: string;
}

export interface NominatimResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  boundingbox?: [string, string, string, string];
  type?: string;
  class?: string;
}
