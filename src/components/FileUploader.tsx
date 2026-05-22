import { useRef, useState } from 'react';
import { Upload, Loader2 } from 'lucide-react';
import type { Cliente } from '../types';
import { parseClientesFile } from '../utils/parsers';
import { geocodeBatch } from '../utils/geocoder';

interface Props {
  onClientesLoaded: (clientes: Cliente[]) => void;
  onError: (msg: string) => void;
}

export default function FileUploader({ onClientesLoaded, onError }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  async function handleFile(file: File) {
    setLoading(true);
    setProgress(null);
    try {
      const parsed = await parseClientesFile(file);
      // Pasamos primero los que ya tienen coords, después geocodificamos los pendientes
      const conCoords = parsed.filter((c) => c.latitud !== undefined && c.longitud !== undefined);
      const sinCoords = parsed.filter((c) => c.latitud === undefined || c.longitud === undefined);
      onClientesLoaded([...conCoords, ...sinCoords]);

      if (sinCoords.length > 0) {
        setProgress({ done: 0, total: sinCoords.length });
        const geocoded: Cliente[] = [];
        let lastFlushAt = Date.now();
        await geocodeBatch(sinCoords, (done, total, c) => {
          setProgress({ done, total });
          geocoded.push(c);
          // Flush incremental cada 25 clientes o cada 5s para que el usuario
          // vea los pines apareciendo en vivo en lotes grandes.
          const enoughCount = done % 25 === 0;
          const enoughTime = Date.now() - lastFlushAt > 5000;
          if (done < total && (enoughCount || enoughTime)) {
            lastFlushAt = Date.now();
            const pendientes = sinCoords.slice(done);
            onClientesLoaded([...conCoords, ...geocoded, ...pendientes]);
          }
        });
        onClientesLoaded([...conCoords, ...geocoded]);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
      setProgress(null);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  return (
    <div className="border border-dashed border-slate-300 rounded-lg p-3 bg-slate-50">
      <label
        htmlFor="file-input"
        className={`flex items-center justify-center gap-2 cursor-pointer text-sm font-medium ${
          loading ? 'text-slate-400' : 'text-slate-700 hover:text-slate-900'
        }`}
      >
        {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
        {loading ? 'Procesando…' : 'Cargar clientes (CSV o XLSX)'}
      </label>
      <input
        ref={inputRef}
        id="file-input"
        type="file"
        accept=".csv,.xlsx,.xls"
        className="hidden"
        disabled={loading}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFile(f);
        }}
      />
      {progress && (
        <div className="mt-2 text-xs text-slate-600">
          Geocodificando {progress.done}/{progress.total}…
          <div className="w-full bg-slate-200 rounded h-1.5 mt-1 overflow-hidden">
            <div
              className="bg-blue-500 h-full transition-all"
              style={{ width: `${(progress.done / progress.total) * 100}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
