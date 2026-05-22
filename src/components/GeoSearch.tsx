import { useEffect, useRef, useState } from 'react';
import { Search, Loader2, X } from 'lucide-react';
import type { NominatimResult } from '../types';
import { searchGeographic } from '../utils/geocoder';

interface Props {
  onSelect: (lat: number, lng: number, label: string) => void;
}

export default function GeoSearch({ onSelect }: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<NominatimResult[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    if (!query.trim()) {
      setResults([]);
      setOpen(false);
      return;
    }
    timerRef.current = window.setTimeout(async () => {
      setLoading(true);
      try {
        const r = await searchGeographic(query, 6);
        setResults(r);
        setOpen(true);
      } catch (err) {
        console.warn(err);
      } finally {
        setLoading(false);
      }
    }, 450);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [query]);

  function handlePick(r: NominatimResult) {
    onSelect(parseFloat(r.lat), parseFloat(r.lon), r.display_name);
    setOpen(false);
    setQuery(r.display_name.split(',').slice(0, 2).join(','));
  }

  return (
    <div className="relative">
      <div className="flex items-center gap-2 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5">
        {loading ? (
          <Loader2 className="w-4 h-4 text-slate-400 animate-spin" />
        ) : (
          <Search className="w-4 h-4 text-slate-400" />
        )}
        <input
          type="text"
          className="flex-1 text-sm outline-none placeholder:text-slate-400"
          placeholder="Buscar dirección, localidad, partido…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => results.length > 0 && setOpen(true)}
        />
        {query && (
          <button
            onClick={() => {
              setQuery('');
              setResults([]);
              setOpen(false);
            }}
            className="text-slate-400 hover:text-slate-700"
            title="Limpiar"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
      {open && results.length > 0 && (
        <ul className="absolute z-[1000] mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-64 overflow-auto">
          {results.map((r) => (
            <li key={r.place_id}>
              <button
                onClick={() => handlePick(r)}
                className="block w-full text-left px-3 py-2 text-xs hover:bg-slate-100 border-b border-slate-100 last:border-b-0"
              >
                {r.display_name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
