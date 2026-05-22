import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import type { Cliente, EstadoGeocode } from '../types';
import { asignarZona } from './zonas';
import { normalize } from './strings';

/**
 * Mapeo flexible de nombres de columna. Cada clave canónica acepta varios alias.
 */
const COLUMN_ALIASES: Record<keyof Cliente, string[]> = {
  id_cliente: ['id_cliente', 'id', 'codigo', 'código', 'cod', 'numero', 'número'],
  nombre_cliente: ['nombre_cliente', 'nombre', 'cliente', 'razon_social', 'razón_social', 'razonsocial'],
  direccion: ['direccion', 'dirección', 'domicilio', 'calle'],
  localidad: ['localidad', 'ciudad', 'barrio'],
  partido: ['partido', 'municipio', 'departamento'],
  provincia: ['provincia', 'estado'],
  codigo_postal: ['codigo_postal', 'código_postal', 'cp', 'codpostal'],
  vendedor: ['vendedor', 'comercial', 'representante', 'asesor'],
  telefono: ['telefono', 'teléfono', 'tel', 'celular', 'movil', 'móvil'],
  email: ['email', 'mail', 'correo', 'e_mail'],
  observaciones: ['observaciones', 'notas', 'comentarios', 'obs'],
  latitud: ['latitud', 'lat', 'latitude'],
  longitud: ['longitud', 'long', 'lng', 'lon', 'longitude'],
  zona: ['zona'],
  estado_geocode: ['estado_geocode'],
};

function findValue(row: Record<string, unknown>, aliases: string[]): unknown {
  const normalizedRow: Record<string, unknown> = {};
  for (const k of Object.keys(row)) {
    normalizedRow[normalize(k).replace(/\s+/g, '_')] = row[k];
  }
  for (const alias of aliases) {
    const key = normalize(alias).replace(/\s+/g, '_');
    if (key in normalizedRow && normalizedRow[key] !== null && normalizedRow[key] !== undefined && normalizedRow[key] !== '') {
      return normalizedRow[key];
    }
  }
  return undefined;
}

function toNumber(v: unknown): number | undefined {
  if (v === null || v === undefined || v === '') return undefined;
  const s = String(v).replace(',', '.').trim();
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : undefined;
}

function toString(v: unknown): string | undefined {
  if (v === null || v === undefined) return undefined;
  const s = String(v).trim();
  return s === '' ? undefined : s;
}

let _autoId = 1;
function generateId() {
  return `auto-${Date.now()}-${_autoId++}`;
}

export function rowToCliente(row: Record<string, unknown>): Cliente {
  const lat = toNumber(findValue(row, COLUMN_ALIASES.latitud));
  const lng = toNumber(findValue(row, COLUMN_ALIASES.longitud));

  const cliente: Cliente = {
    id_cliente: toString(findValue(row, COLUMN_ALIASES.id_cliente)) ?? generateId(),
    nombre_cliente: toString(findValue(row, COLUMN_ALIASES.nombre_cliente)) ?? 'Sin nombre',
    direccion: toString(findValue(row, COLUMN_ALIASES.direccion)),
    localidad: toString(findValue(row, COLUMN_ALIASES.localidad)),
    partido: toString(findValue(row, COLUMN_ALIASES.partido)),
    provincia: toString(findValue(row, COLUMN_ALIASES.provincia)),
    codigo_postal: toString(findValue(row, COLUMN_ALIASES.codigo_postal)),
    vendedor: toString(findValue(row, COLUMN_ALIASES.vendedor)),
    telefono: toString(findValue(row, COLUMN_ALIASES.telefono)),
    email: toString(findValue(row, COLUMN_ALIASES.email)),
    observaciones: toString(findValue(row, COLUMN_ALIASES.observaciones)),
    latitud: lat,
    longitud: lng,
    estado_geocode: lat !== undefined && lng !== undefined ? 'manual' : ('pendiente' as EstadoGeocode),
  };

  cliente.zona = asignarZona(cliente);
  return cliente;
}

export async function parseCSV(file: File): Promise<Cliente[]> {
  return new Promise((resolve, reject) => {
    Papa.parse<Record<string, unknown>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (result) => {
        try {
          const clientes = result.data
            .filter((r) => r && typeof r === 'object')
            .map((r) => rowToCliente(r));
          resolve(clientes);
        } catch (err) {
          reject(err);
        }
      },
      error: reject,
    });
  });
}

export async function parseXLSX(file: File): Promise<Cliente[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return [];
  const sheet = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  return rows.map((r) => rowToCliente(r));
}

export async function parseClientesFile(file: File): Promise<Cliente[]> {
  const ext = file.name.split('.').pop()?.toLowerCase();
  if (ext === 'csv' || ext === 'txt') return parseCSV(file);
  if (ext === 'xlsx' || ext === 'xls') return parseXLSX(file);
  throw new Error(`Formato no soportado: .${ext}. Usá CSV o XLSX.`);
}
