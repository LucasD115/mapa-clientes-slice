import { Eye, EyeOff } from 'lucide-react';
import { ZONAS, COLORES_ZONA } from '../config/zonas';

interface Props {
  mostrarZonas: boolean;
  onToggleZonas: () => void;
  disponible: boolean;
}

export default function Legend({ mostrarZonas, onToggleZonas, disponible }: Props) {
  return (
    <div className="text-xs space-y-1.5">
      <div className="flex items-center justify-between">
        <div className="font-medium text-slate-700">Zonas comerciales</div>
        {disponible && (
          <button
            onClick={onToggleZonas}
            className="flex items-center gap-1 text-[11px] text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded px-1.5 py-0.5"
            title={mostrarZonas ? 'Ocultar polígonos de zonas en el mapa' : 'Mostrar polígonos de zonas en el mapa'}
          >
            {mostrarZonas ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
            {mostrarZonas ? 'Visible' : 'Oculto'}
          </button>
        )}
      </div>
      <ul className="space-y-1">
        {ZONAS.map((z) => (
          <li key={z} className="flex items-center gap-2 text-slate-600">
            <span
              className="w-3 h-3 rounded-sm border"
              style={{
                background: `${COLORES_ZONA[z]}33`,
                borderColor: COLORES_ZONA[z],
              }}
            />
            {z}
          </li>
        ))}
      </ul>
    </div>
  );
}
