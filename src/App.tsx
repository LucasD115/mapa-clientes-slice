import { useEffect, useMemo, useRef, useState } from 'react';
import { Map as MapIcon, Users, X, Loader2, AlertCircle, RefreshCw, Trash2 } from 'lucide-react';
import { geocodeBatch } from './utils/geocoder';
import { parseClientesFile } from './utils/parsers';
import MapView from './components/MapView';
import FileUploader from './components/FileUploader';
import GeoSearch from './components/GeoSearch';
import Filtros from './components/Filtros';
import ClienteList from './components/ClienteList';
import Legend from './components/Legend';
import type { Cliente, FiltrosClientes, Highlight, ZonaComercial } from './types';
import { FILTROS_INICIALES, esAproximado } from './types';
import { aplicarFiltros } from './utils/filtros';
import { getClientesSource } from './data/ClientesSource';
import {
  fetchLocalidadBoundary,
  fetchPartidoBoundary,
  fetchProvinciaBoundary,
  fetchZonaBoundaries,
  type ZonaBoundaryProgress,
} from './utils/boundaries';
import { COLORES_ZONA } from './config/zonas';

const NEUTRAL_BOUNDARY_COLOR = '#4338ca';

interface BoundaryState {
  features: GeoJSON.Feature[];
  color: string;
  label: string;
  /** texto extra (ej. partidos no encontrados, zona sin polígono) */
  notice?: string;
  loading: boolean;
  progress?: ZonaBoundaryProgress;
}

const EMPTY_BOUNDARY: BoundaryState = {
  features: [],
  color: NEUTRAL_BOUNDARY_COLOR,
  label: '',
  loading: false,
};

export default function App() {
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [filtros, setFiltros] = useState<FiltrosClientes>(FILTROS_INICIALES);
  const [focus, setFocus] = useState<{ lat: number; lng: number; zoom?: number } | null>(null);
  const [highlight, setHighlight] = useState<Highlight | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [boundary, setBoundary] = useState<BoundaryState>(EMPTY_BOUNDARY);
  const [reprocesando, setReprocesando] = useState<{ done: number; total: number } | null>(null);
  const [autoCargando, setAutoCargando] = useState<{ done: number; total: number; fuente: string } | null>(null);
  const [zonasOverlay, setZonasOverlay] = useState<GeoJSON.FeatureCollection | null>(null);
  const [mostrarZonas, setMostrarZonas] = useState(true);

  // Cargar el geojson estático con las zonas comerciales (CABA + GBA)
  useEffect(() => {
    fetch('/data/zonas.geojson')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && data.type === 'FeatureCollection') setZonasOverlay(data);
      })
      .catch((err) => console.warn('No se pudo cargar zonas.geojson', err));
  }, []);

  // Boot:
  //  1. Carga lo que haya en localStorage (instantáneo).
  //  2. Si no hay nada, intenta fetchear `/data/clientes.csv` (lo que pongas en
  //     public/data/clientes.csv) y lo geocodifica en background.
  //  3. Si quedaron clientes en `pendiente` de una sesión anterior, los resume.
  useEffect(() => {
    let cancelled = false;
    async function boot() {
      const existing = await getClientesSource().list();
      if (existing.length > 0) {
        if (!cancelled) setClientes(existing);
        // Resumir pendientes (corte de sesión anterior).
        const pendientes = existing.filter((c) => c.estado_geocode === 'pendiente');
        if (pendientes.length > 0) {
          await procesarBatch(pendientes, existing, cancelled);
        }
        return;
      }

      // Sin datos guardados → intentar archivo predeterminado.
      // 1ro buscamos JSON ya geocodificado (carga instantánea).
      // Si no hay, caemos a xlsx/xls/csv y geocodificamos en background.
      try {
        const respJson = await fetch('/data/clientes.json');
        if (respJson.ok) {
          const data = (await respJson.json()) as Cliente[];
          if (Array.isArray(data) && data.length > 0 && !cancelled) {
            setClientes(data);
            await getClientesSource().replaceAll(data);
            return;
          }
        }
      } catch (err) {
        console.warn('Fallo al intentar /data/clientes.json', err);
      }

      const candidatos = ['/data/clientes.xlsx', '/data/clientes.xls', '/data/clientes.csv'];
      let parsed: Cliente[] | null = null;
      let fuenteUsada = '';
      for (const url of candidatos) {
        try {
          const resp = await fetch(url);
          if (!resp.ok) continue;
          const blob = await resp.blob();
          const filename = url.split('/').pop()!;
          const file = new File([blob], filename, { type: blob.type });
          parsed = await parseClientesFile(file);
          fuenteUsada = url;
          break;
        } catch (err) {
          console.warn(`Fallo al intentar ${url}`, err);
        }
      }
      if (!parsed || parsed.length === 0 || cancelled) return;

      setClientes(parsed);
      await getClientesSource().replaceAll(parsed);
      const sinCoords = parsed.filter((c) => c.latitud === undefined || c.longitud === undefined);
      if (sinCoords.length > 0) {
        await procesarBatch(sinCoords, parsed, cancelled, fuenteUsada);
      }
    }

    async function procesarBatch(
      pendientes: Cliente[],
      todosBase: Cliente[],
      isCancelled: boolean,
      fuente = 'clientes guardados'
    ) {
      if (isCancelled) return;
      setAutoCargando({ done: 0, total: pendientes.length, fuente });
      const conCoords = todosBase.filter((c) => c.latitud !== undefined && c.longitud !== undefined);
      const procesados: Cliente[] = [];
      let lastFlush = Date.now();
      await geocodeBatch(pendientes, (done, total, c) => {
        procesados.push(c);
        setAutoCargando({ done, total, fuente });
        if (done < total && (done % 25 === 0 || Date.now() - lastFlush > 5000)) {
          lastFlush = Date.now();
          const pendingTail = pendientes.slice(done);
          const merged = [...conCoords, ...procesados, ...pendingTail];
          setClientes(merged);
          getClientesSource().replaceAll(merged);
        }
      });
      const finales = [...conCoords, ...procesados];
      setClientes(finales);
      await getClientesSource().replaceAll(finales);
      setAutoCargando(null);
    }

    boot();
    return () => {
      cancelled = true;
    };
  }, []);

  const clientesFiltrados = useMemo(
    () => aplicarFiltros(clientes, filtros),
    [clientes, filtros]
  );

  // ---- Boundaries según filtros (más específico gana) ----
  const fetchToken = useRef(0);
  useEffect(() => {
    const token = ++fetchToken.current;
    const cancelled = () => fetchToken.current !== token;

    async function run() {
      // Orden de especificidad: localidad > partido > provincia > zona
      if (filtros.localidad) {
        setBoundary({
          features: [],
          color: NEUTRAL_BOUNDARY_COLOR,
          label: filtros.localidad,
          loading: true,
        });
        // Pasamos contexto si está disponible (por algún cliente con esa localidad)
        const ctx = clientes.find((c) => c.localidad === filtros.localidad);
        const r = await fetchLocalidadBoundary(filtros.localidad, {
          partido: ctx?.partido,
          provincia: ctx?.provincia,
        });
        if (cancelled()) return;
        if (!r) {
          setBoundary({
            features: [],
            color: NEUTRAL_BOUNDARY_COLOR,
            label: filtros.localidad,
            notice: 'No se encontró un polígono para esta localidad.',
            loading: false,
          });
        } else {
          setBoundary({
            features: [{ type: 'Feature', properties: { name: filtros.localidad }, geometry: r.geom }],
            color: NEUTRAL_BOUNDARY_COLOR,
            label: filtros.localidad,
            loading: false,
          });
        }
        return;
      }

      if (filtros.partido) {
        setBoundary({
          features: [],
          color: NEUTRAL_BOUNDARY_COLOR,
          label: filtros.partido,
          loading: true,
        });
        const ctx = clientes.find((c) => c.partido === filtros.partido);
        const r = await fetchPartidoBoundary(filtros.partido, ctx?.provincia);
        if (cancelled()) return;
        if (!r) {
          setBoundary({
            features: [],
            color: NEUTRAL_BOUNDARY_COLOR,
            label: filtros.partido,
            notice: 'No se encontró un polígono para este partido.',
            loading: false,
          });
        } else {
          setBoundary({
            features: [{ type: 'Feature', properties: { name: filtros.partido }, geometry: r.geom }],
            color: NEUTRAL_BOUNDARY_COLOR,
            label: filtros.partido,
            loading: false,
          });
        }
        return;
      }

      if (filtros.provincia) {
        setBoundary({
          features: [],
          color: NEUTRAL_BOUNDARY_COLOR,
          label: filtros.provincia,
          loading: true,
        });
        const r = await fetchProvinciaBoundary(filtros.provincia);
        if (cancelled()) return;
        if (!r) {
          setBoundary({
            features: [],
            color: NEUTRAL_BOUNDARY_COLOR,
            label: filtros.provincia,
            notice: 'No se encontró un polígono para esta provincia.',
            loading: false,
          });
        } else {
          setBoundary({
            features: [{ type: 'Feature', properties: { name: filtros.provincia }, geometry: r.geom }],
            color: NEUTRAL_BOUNDARY_COLOR,
            label: filtros.provincia,
            loading: false,
          });
        }
        return;
      }

      if (filtros.zona) {
        const zona = filtros.zona as ZonaComercial;
        const color = COLORES_ZONA[zona] ?? NEUTRAL_BOUNDARY_COLOR;
        setBoundary({
          features: [],
          color,
          label: zona,
          loading: true,
          progress: { done: 0, total: 1, partido: '' },
        });
        const r = await fetchZonaBoundaries(zona, (p) => {
          if (!cancelled()) {
            setBoundary((prev) => ({ ...prev, progress: p }));
          }
        });
        if (cancelled()) return;
        let notice: string | undefined;
        if (r.unsupported) {
          notice = 'Esta zona no tiene un polígono oficial (es una agrupación comercial).';
        } else if (r.missing.length > 0) {
          notice = `Sin polígono para: ${r.missing.slice(0, 3).join(', ')}${r.missing.length > 3 ? '…' : ''}`;
        }
        setBoundary({
          features: r.features,
          color,
          label: zona,
          notice,
          loading: false,
        });
        return;
      }

      // Sin filtro geográfico → limpiar boundary
      setBoundary(EMPTY_BOUNDARY);
    }

    run();
    // No-op cleanup: el token cancela writes
  }, [filtros.localidad, filtros.partido, filtros.provincia, filtros.zona, clientes]);

  const boundaryFC = useMemo<GeoJSON.FeatureCollection | null>(() => {
    if (boundary.features.length === 0) return null;
    return { type: 'FeatureCollection', features: boundary.features };
  }, [boundary.features]);

  async function handleClientesLoaded(nuevos: Cliente[]) {
    setClientes(nuevos);
    await getClientesSource().replaceAll(nuevos);
  }

  async function handleBorrarTodo() {
    if (!window.confirm('¿Borrar todos los clientes guardados? El CSV predeterminado se va a re-cargar y re-geocodificar.')) {
      return;
    }
    await getClientesSource().clear();
    setClientes([]);
    // Recargar para disparar la auto-carga del CSV predeterminado
    window.location.reload();
  }

  function handleClienteSelect(c: Cliente) {
    if (c.latitud === undefined || c.longitud === undefined) return;
    setFocus({ lat: c.latitud, lng: c.longitud, zoom: 16 });
    setHighlight({
      lat: c.latitud,
      lng: c.longitud,
      tipo: 'cliente',
      label: c.nombre_cliente,
      sublabel: [c.direccion, c.localidad, c.partido].filter(Boolean).join(' · '),
    });
  }

  function handleGeoSelect(lat: number, lng: number, label: string) {
    setFocus({ lat, lng, zoom: 15 });
    const partes = label.split(',').map((s) => s.trim()).filter(Boolean);
    setHighlight({
      lat,
      lng,
      tipo: 'busqueda',
      label: partes.slice(0, 2).join(', ') || label,
      sublabel: partes.slice(2).join(', ') || undefined,
    });
  }

  function handleClearHighlight() {
    setHighlight(null);
  }

  async function handleReprocesarSinUbicar() {
    // Re-intenta geocoding sobre los que quedaron como `no_encontrado` (el cache
    // de las queries fallidas hace que esto sea mucho más rápido que la 1ra vez:
    // sólo se hacen las queries de nivel localidad/partido/provincia nuevas).
    const sinUbicar = clientes.filter((c) => c.estado_geocode === 'no_encontrado');
    if (sinUbicar.length === 0) return;

    setReprocesando({ done: 0, total: sinUbicar.length });
    // Marcamos como pendiente para que el contador refleje el trabajo.
    const limpios = sinUbicar.map((c) => ({ ...c, estado_geocode: 'pendiente' as const }));
    const otros = clientes.filter((c) => c.estado_geocode !== 'no_encontrado');
    setClientes([...otros, ...limpios]);

    const procesados: Cliente[] = [];
    let lastFlush = Date.now();
    await geocodeBatch(limpios, (done, total, c) => {
      setReprocesando({ done, total });
      procesados.push(c);
      if (done < total && (done % 25 === 0 || Date.now() - lastFlush > 5000)) {
        lastFlush = Date.now();
        const pendingTail = limpios.slice(done);
        setClientes([...otros, ...procesados, ...pendingTail]);
      }
    });
    const finales = [...otros, ...procesados];
    setClientes(finales);
    await getClientesSource().replaceAll(finales);
    setReprocesando(null);
  }

  const totalEnMapa = clientes.filter((c) => c.latitud !== undefined && c.longitud !== undefined).length;
  const totalAproximados = clientes.filter((c) => esAproximado(c.estado_geocode)).length;
  const totalSinUbicar = clientes.filter((c) => c.estado_geocode === 'no_encontrado').length;
  const totalPendientes = clientes.filter((c) => c.estado_geocode === 'pendiente').length;

  return (
    <div className="flex h-full w-full">
      {/* Sidebar */}
      <aside
        className={`${
          sidebarOpen ? 'w-[360px]' : 'w-0'
        } shrink-0 transition-all duration-200 overflow-hidden bg-white border-r border-slate-200 flex flex-col`}
      >
        <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2">
          <MapIcon className="w-5 h-5 text-blue-600" />
          <h1 className="font-semibold text-slate-900 text-base">Mapa de Clientes · Argentina</h1>
        </div>

        <div className="p-3 space-y-3 overflow-y-auto flex-1">
          <section>
            <h2 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide mb-1.5">
              Buscar en el mapa
            </h2>
            <GeoSearch onSelect={handleGeoSelect} />
          </section>

          <section>
            <div className="flex items-center justify-between mb-1.5">
              <h2 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                Datos
              </h2>
              {clientes.length > 0 && (
                <button
                  onClick={handleBorrarTodo}
                  className="text-[10px] text-slate-400 hover:text-red-600 flex items-center gap-0.5"
                  title="Borra los clientes guardados y recarga el CSV predeterminado"
                >
                  <Trash2 className="w-3 h-3" /> Borrar todo
                </button>
              )}
            </div>
            {autoCargando && (
              <div className="mb-2 text-xs text-slate-600 bg-blue-50 border border-blue-200 rounded px-2 py-1.5">
                <div className="flex items-center gap-1.5 mb-1">
                  <Loader2 className="w-3 h-3 animate-spin shrink-0 text-blue-600" />
                  <span className="flex-1 truncate">
                    Geocodificando ({autoCargando.done}/{autoCargando.total})
                  </span>
                </div>
                <div className="w-full bg-blue-100 rounded h-1.5 overflow-hidden">
                  <div
                    className="bg-blue-500 h-full transition-all"
                    style={{ width: `${(autoCargando.done / autoCargando.total) * 100}%` }}
                  />
                </div>
                <div className="text-[10px] text-slate-500 mt-1 truncate">
                  fuente: {autoCargando.fuente}
                </div>
              </div>
            )}
            <FileUploader onClientesLoaded={handleClientesLoaded} onError={setError} />
            {error && (
              <div className="mt-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded px-2 py-1 flex items-start gap-1">
                <span className="flex-1">{error}</span>
                <button onClick={() => setError(null)} className="text-red-700 hover:text-red-900">
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
            {clientes.length > 0 && (
              <div className="mt-2 text-xs text-slate-600 grid grid-cols-2 gap-2">
                <div className="bg-emerald-50 text-emerald-800 rounded px-2 py-1">
                  <strong>{totalEnMapa}</strong> en mapa
                </div>
                {totalAproximados > 0 && (
                  <div
                    className="bg-blue-50 text-blue-800 rounded px-2 py-1"
                    title="Ubicaciones aproximadas (centro de localidad/partido/provincia)"
                  >
                    <strong>{totalAproximados}</strong> aproximados
                  </div>
                )}
                {totalPendientes > 0 && (
                  <div className="bg-slate-100 text-slate-700 rounded px-2 py-1">
                    <strong>{totalPendientes}</strong> procesando…
                  </div>
                )}
                {totalSinUbicar > 0 && (
                  <div className="bg-red-50 text-red-800 rounded px-2 py-1">
                    <strong>{totalSinUbicar}</strong> sin ubicar
                  </div>
                )}
              </div>
            )}
            {totalSinUbicar > 0 && !reprocesando && (
              <button
                onClick={handleReprocesarSinUbicar}
                className="mt-2 w-full flex items-center justify-center gap-1.5 text-xs text-blue-700 hover:text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded px-2 py-1.5"
                title="Reintenta el geocoding sobre los clientes sin ubicar usando la cadena de fallback (localidad → partido → provincia)"
              >
                <RefreshCw className="w-3 h-3" />
                Re-procesar sin ubicar ({totalSinUbicar})
              </button>
            )}
            {reprocesando && (
              <div className="mt-2 text-xs text-slate-600">
                Re-procesando {reprocesando.done}/{reprocesando.total}…
                <div className="w-full bg-slate-200 rounded h-1.5 mt-1 overflow-hidden">
                  <div
                    className="bg-blue-500 h-full transition-all"
                    style={{ width: `${(reprocesando.done / reprocesando.total) * 100}%` }}
                  />
                </div>
              </div>
            )}
          </section>

          {clientes.length > 0 && (
            <section>
              <h2 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide mb-1.5">
                Filtros
              </h2>
              <Filtros
                clientes={clientes}
                filtros={filtros}
                onChange={setFiltros}
                onReset={() => setFiltros(FILTROS_INICIALES)}
              />
              <BoundaryStatus state={boundary} />
            </section>
          )}

          {clientes.length > 0 && (
            <section className="flex-1 min-h-0">
              <div className="flex items-center justify-between mb-1.5">
                <h2 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide flex items-center gap-1">
                  <Users className="w-3 h-3" /> Clientes
                </h2>
                <span className="text-xs text-slate-500">
                  {clientesFiltrados.length} de {clientes.length}
                </span>
              </div>
              <div className="border border-slate-200 rounded-lg bg-white max-h-[40vh] overflow-y-auto">
                <ClienteList clientes={clientesFiltrados} onSelect={handleClienteSelect} />
              </div>
            </section>
          )}

          <section>
            <Legend
              mostrarZonas={mostrarZonas}
              onToggleZonas={() => setMostrarZonas((v) => !v)}
              disponible={zonasOverlay !== null}
            />
          </section>
        </div>

        <div className="px-3 py-2 border-t border-slate-200 text-[10px] text-slate-400">
          Tiles &copy; OpenStreetMap · Geocoding por Nominatim
        </div>
      </aside>

      <button
        onClick={() => setSidebarOpen((v) => !v)}
        className="absolute top-3 z-[1000] bg-white shadow-md border border-slate-200 rounded-r-md px-1.5 py-1.5 hover:bg-slate-50"
        style={{ left: sidebarOpen ? 360 : 0 }}
        title={sidebarOpen ? 'Ocultar panel' : 'Mostrar panel'}
      >
        {sidebarOpen ? '◀' : '▶'}
      </button>

      <main className="flex-1 relative">
        <MapView
          clientes={clientesFiltrados}
          focus={focus}
          highlight={highlight}
          boundaries={boundaryFC}
          boundaryColor={boundary.color}
          zonasOverlay={mostrarZonas ? zonasOverlay : null}
          onClienteClick={handleClienteSelect}
        />
        {highlight && (
          <button
            onClick={handleClearHighlight}
            className="absolute top-3 right-3 z-[1000] bg-white shadow-md border border-slate-200 rounded-md px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-1"
            title="Quitar marcador de ubicación"
          >
            <X className="w-3 h-3" /> Quitar marcador
          </button>
        )}
      </main>
    </div>
  );
}

function BoundaryStatus({ state }: { state: BoundaryState }) {
  if (!state.label) return null;
  if (state.loading) {
    return (
      <div className="mt-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded px-2 py-1.5 flex items-center gap-2">
        <Loader2 className="w-3 h-3 animate-spin shrink-0" />
        <span className="flex-1 truncate">
          Cargando límite de <strong>{state.label}</strong>
          {state.progress && state.progress.total > 1 && (
            <> · {state.progress.done}/{state.progress.total} ({state.progress.partido})</>
          )}
        </span>
      </div>
    );
  }
  if (state.notice) {
    return (
      <div className="mt-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1.5 flex items-start gap-1.5">
        <AlertCircle className="w-3 h-3 mt-0.5 shrink-0" />
        <span className="flex-1">{state.notice}</span>
      </div>
    );
  }
  if (state.features.length > 0) {
    return (
      <div className="mt-2 text-xs text-slate-600 flex items-center gap-1.5">
        <span className="w-2.5 h-2.5 rounded-sm" style={{ background: state.color, opacity: 0.6 }} />
        Mostrando límite de <strong className="ml-0.5">{state.label}</strong>
        {state.features.length > 1 && <span className="text-slate-400">({state.features.length} partidos)</span>}
      </div>
    );
  }
  return null;
}
