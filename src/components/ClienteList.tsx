import { MapPin, AlertTriangle, HelpCircle, Crosshair } from 'lucide-react';
import type { Cliente } from '../types';
import { COLORES_ZONA } from '../config/zonas';

const TEXTO_APROXIMADO: Record<string, string> = {
  aproximado_localidad: 'aprox. localidad',
  aproximado_partido: 'aprox. partido',
  aproximado_provincia: 'aprox. provincia',
};

interface Props {
  clientes: Cliente[];
  onSelect: (c: Cliente) => void;
}

export default function ClienteList({ clientes, onSelect }: Props) {
  if (clientes.length === 0) {
    return (
      <div className="text-xs text-slate-500 italic py-4 text-center">
        No hay clientes que coincidan con los filtros.
      </div>
    );
  }

  return (
    <ul className="divide-y divide-slate-100">
      {clientes.map((c) => {
        const zona = c.zona ?? 'Sin clasificar';
        const color = COLORES_ZONA[zona];
        const sinCoords = c.latitud === undefined || c.longitud === undefined;
        return (
          <li key={c.id_cliente}>
            <button
              onClick={() => onSelect(c)}
              disabled={sinCoords}
              className={`w-full text-left px-2 py-2 hover:bg-slate-50 disabled:opacity-60 disabled:cursor-not-allowed ${
                sinCoords ? '' : 'cursor-pointer'
              }`}
            >
              <div className="flex items-start gap-2">
                <span
                  className="mt-1 w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ background: color }}
                  title={zona}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-slate-900 truncate">
                    {c.nombre_cliente}
                  </div>
                  <div className="text-xs text-slate-500 truncate">
                    {[c.direccion, c.localidad].filter(Boolean).join(' · ')}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1 flex-wrap">
                    {c.vendedor && <span>👤 {c.vendedor}</span>}
                    {c.estado_geocode === 'dudoso' && (
                      <span className="text-amber-600 flex items-center gap-0.5">
                        <HelpCircle className="w-3 h-3" /> dudoso
                      </span>
                    )}
                    {TEXTO_APROXIMADO[c.estado_geocode] && (
                      <span className="text-blue-600 flex items-center gap-0.5" title="Ubicación aproximada">
                        <Crosshair className="w-3 h-3" /> {TEXTO_APROXIMADO[c.estado_geocode]}
                      </span>
                    )}
                    {c.estado_geocode === 'no_encontrado' && (
                      <span className="text-red-600 flex items-center gap-0.5">
                        <AlertTriangle className="w-3 h-3" /> sin ubicar
                      </span>
                    )}
                    {!sinCoords && (c.estado_geocode === 'encontrado' || c.estado_geocode === 'manual') && (
                      <span className="text-emerald-600 flex items-center gap-0.5">
                        <MapPin className="w-3 h-3" /> ok
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
