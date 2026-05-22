import { useMemo } from 'react';
import { Search, RotateCcw } from 'lucide-react';
import type { Cliente, FiltrosClientes } from '../types';
import { ZONAS } from '../config/zonas';
import SearchableSelect from './SearchableSelect';

interface Props {
  clientes: Cliente[];
  filtros: FiltrosClientes;
  onChange: (f: FiltrosClientes) => void;
  onReset: () => void;
}

function uniqueValues(clientes: Cliente[], field: keyof Cliente): string[] {
  const set = new Set<string>();
  for (const c of clientes) {
    const v = c[field];
    if (typeof v === 'string' && v.trim()) set.add(v.trim());
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
}

export default function Filtros({ clientes, filtros, onChange, onReset }: Props) {
  const vendedores = useMemo(() => uniqueValues(clientes, 'vendedor'), [clientes]);
  const localidades = useMemo(() => uniqueValues(clientes, 'localidad'), [clientes]);
  const partidos = useMemo(() => uniqueValues(clientes, 'partido'), [clientes]);
  const provincias = useMemo(() => uniqueValues(clientes, 'provincia'), [clientes]);

  function update<K extends keyof FiltrosClientes>(key: K, value: FiltrosClientes[K]) {
    onChange({ ...filtros, [key]: value });
  }

  const hayFiltros = Object.values(filtros).some((v) => v && v !== '');

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5">
        <Search className="w-4 h-4 text-slate-400" />
        <input
          type="text"
          className="flex-1 text-sm outline-none placeholder:text-slate-400"
          placeholder="Buscar cliente, dirección…"
          value={filtros.texto}
          onChange={(e) => update('texto', e.target.value)}
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <SearchableSelect label="Vendedor" value={filtros.vendedor} options={vendedores} onChange={(v) => update('vendedor', v)} />
        <SearchableSelect label="Zona" value={filtros.zona} options={[...ZONAS]} onChange={(v) => update('zona', v)} />
        <SearchableSelect label="Provincia" value={filtros.provincia} options={provincias} onChange={(v) => update('provincia', v)} />
        <SearchableSelect label="Partido" value={filtros.partido} options={partidos} onChange={(v) => update('partido', v)} />
        <SearchableSelect
          label="Localidad"
          value={filtros.localidad}
          options={localidades}
          onChange={(v) => update('localidad', v)}
          className="col-span-2"
        />
      </div>

      {hayFiltros && (
        <button
          onClick={onReset}
          className="flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900"
        >
          <RotateCcw className="w-3 h-3" /> Limpiar filtros
        </button>
      )}
    </div>
  );
}
