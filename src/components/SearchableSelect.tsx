import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { normalize } from '../utils/strings';

interface Props {
  label: string;
  value: string;
  options: string[];
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
  /** Máximo de items renderizados en el dropdown (default 80). */
  maxResults?: number;
}

/**
 * Combobox con búsqueda tipeable: filtra opciones case/tilde-insensitive,
 * navegación por teclado (↑↓ Enter Esc), "Todos" para resetear.
 * Pensado para listas grandes (~300+ localidades).
 */
export default function SearchableSelect({
  label,
  value,
  options,
  onChange,
  placeholder = 'Todos',
  className = '',
  maxResults = 80,
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  // Sincronizar el input con el `value` cuando NO está abierto (para que
  // afuera del foco se muestre la selección actual).
  useEffect(() => {
    if (!open) setQuery(value);
  }, [value, open]);

  // Click fuera → cerrar y descartar el query parcial
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery(value);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [value]);

  const filtered = useMemo(() => {
    const q = normalize(query);
    // Si la query coincide exactamente con el value, mostramos todas
    // (caso típico: input abierto sin haber tipeado todavía).
    if (!q || q === normalize(value)) return options;
    return options.filter((o) => normalize(o).includes(q));
  }, [options, query, value]);

  function select(opt: string) {
    onChange(opt);
    setQuery(opt);
    setOpen(false);
    inputRef.current?.blur();
  }

  function clear(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    onChange('');
    setQuery('');
    setOpen(true);
    inputRef.current?.focus();
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      setHighlightedIndex((i) => Math.min(i + 1, Math.min(filtered.length, maxResults) - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((i) => Math.max(i - 1, -1)); // -1 = la fila "Todos"
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      if (highlightedIndex === -1) {
        select('');
      } else if (filtered[highlightedIndex]) {
        select(filtered[highlightedIndex]);
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
      setQuery(value);
      inputRef.current?.blur();
    }
  }

  // Mantener la fila resaltada visible al hacer scroll con flechas
  useEffect(() => {
    if (!open || !listRef.current) return;
    const idx = highlightedIndex + 1; // +1 por la fila "Todos"
    const el = listRef.current.children[idx] as HTMLElement | undefined;
    if (el) el.scrollIntoView({ block: 'nearest' });
  }, [highlightedIndex, open]);

  const visible = filtered.slice(0, maxResults);
  const overflow = filtered.length - visible.length;

  return (
    <label className={`text-xs text-slate-600 ${className}`}>
      <span className="block mb-0.5">{label}</span>
      <div ref={containerRef} className="relative">
        <div className="flex items-center gap-1 bg-white border border-slate-300 rounded-md px-2 py-1.5 focus-within:border-slate-500">
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
              setHighlightedIndex(0);
            }}
            onFocus={() => {
              setOpen(true);
              setHighlightedIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            className="flex-1 text-sm outline-none placeholder:text-slate-400 min-w-0 bg-transparent"
          />
          {value && (
            <button
              onMouseDown={clear}
              className="text-slate-400 hover:text-slate-700 shrink-0"
              title="Limpiar filtro"
              type="button"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <ChevronDown
            className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </div>
        {open && (
          <ul
            ref={listRef}
            className="absolute z-[1001] mt-0.5 w-full bg-white border border-slate-200 rounded-md shadow-lg max-h-60 overflow-auto"
          >
            <li>
              <button
                type="button"
                onClick={() => select('')}
                onMouseEnter={() => setHighlightedIndex(-1)}
                className={`block w-full text-left px-2 py-1.5 text-xs hover:bg-slate-100 border-b border-slate-100 ${
                  highlightedIndex === -1 ? 'bg-slate-100' : ''
                } ${value === '' ? 'font-medium text-slate-900' : 'text-slate-500'}`}
              >
                {placeholder}
              </button>
            </li>
            {visible.length === 0 ? (
              <li className="px-2 py-2 text-xs text-slate-400 italic">Sin resultados</li>
            ) : (
              visible.map((o, i) => (
                <li key={o}>
                  <button
                    type="button"
                    onMouseEnter={() => setHighlightedIndex(i)}
                    onClick={() => select(o)}
                    className={`block w-full text-left px-2 py-1.5 text-xs hover:bg-slate-100 ${
                      i === highlightedIndex ? 'bg-slate-100' : ''
                    } ${value === o ? 'font-medium text-slate-900' : ''}`}
                  >
                    {o}
                  </button>
                </li>
              ))
            )}
            {overflow > 0 && (
              <li className="px-2 py-1 text-[10px] text-slate-400 italic border-t border-slate-100 bg-slate-50">
                +{overflow} más — seguí escribiendo para afinar
              </li>
            )}
          </ul>
        )}
      </div>
    </label>
  );
}
