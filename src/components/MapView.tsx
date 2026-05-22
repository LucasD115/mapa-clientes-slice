import { useEffect, useMemo, useRef } from 'react';
import { MapContainer, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet.markercluster';
import type { Cliente, Highlight } from '../types';
import { CLASE_CSS_ZONA, COLORES_ZONA } from '../config/zonas';

interface MapViewProps {
  clientes: Cliente[];
  focus: { lat: number; lng: number; zoom?: number } | null;
  highlight: Highlight | null;
  boundaries: GeoJSON.FeatureCollection | null;
  boundaryColor: string;
  /** Capa permanente con todas las zonas comerciales (toggle del sidebar). */
  zonasOverlay: GeoJSON.FeatureCollection | null;
  onClienteClick?: (c: Cliente) => void;
}

const DEFAULT_CENTER: [number, number] = [-38.4, -63.6];
const DEFAULT_ZOOM = 4;

function MapFocus({ focus }: { focus: MapViewProps['focus'] }) {
  const map = useMap();
  useEffect(() => {
    if (focus) {
      map.flyTo([focus.lat, focus.lng], focus.zoom ?? 14, { duration: 0.8 });
    }
  }, [focus, map]);
  return null;
}

function ClusterLayer({
  clientes,
  onClienteClick,
}: {
  clientes: Cliente[];
  onClienteClick?: (c: Cliente) => void;
}) {
  const map = useMap();
  const clusterRef = useRef<L.MarkerClusterGroup | null>(null);

  useEffect(() => {
    if (!clusterRef.current) {
      clusterRef.current = (L as any).markerClusterGroup({
        showCoverageOnHover: false,
        spiderfyOnMaxZoom: true,
        maxClusterRadius: 50,
      }) as L.MarkerClusterGroup;
      map.addLayer(clusterRef.current);
    }

    const cluster = clusterRef.current!;
    cluster.clearLayers();

    const markers: L.Marker[] = [];
    for (const c of clientes) {
      if (c.latitud === undefined || c.longitud === undefined) continue;
      const zona = c.zona ?? 'Sin clasificar';
      const claseZona = CLASE_CSS_ZONA[zona];
      const icon = L.divIcon({
        className: 'leaflet-div-icon',
        html: `<div class="marker-pin ${claseZona}"><div class="dot"></div></div>`,
        iconSize: [22, 22],
        iconAnchor: [11, 22],
        popupAnchor: [0, -20],
      });
      const marker = L.marker([c.latitud, c.longitud], { icon });
      marker.bindPopup(buildPopupHtml(c), { className: 'cliente-popup' });
      marker.on('click', () => onClienteClick?.(c));
      markers.push(marker);
    }
    cluster.addLayers(markers);
    return () => {
      cluster.clearLayers();
    };
  }, [clientes, map, onClienteClick]);

  useEffect(() => {
    return () => {
      if (clusterRef.current) {
        map.removeLayer(clusterRef.current);
        clusterRef.current = null;
      }
    };
  }, [map]);

  return null;
}

/**
 * Marker destacado que se muestra encima del cluster cuando el usuario:
 *  - Selecciona una búsqueda geográfica (Nominatim) → pin naranja.
 *  - Selecciona un cliente del listado o del popup → pin azul.
 * Tiene animación de pulso y popup con el label/sublabel.
 */
function HighlightLayer({ highlight }: { highlight: Highlight | null }) {
  const map = useMap();
  const markerRef = useRef<L.Marker | null>(null);

  useEffect(() => {
    // Limpiar el anterior si lo hay
    if (markerRef.current) {
      map.removeLayer(markerRef.current);
      markerRef.current = null;
    }

    if (!highlight) return;

    const tipoClass = highlight.tipo === 'cliente' ? 'tipo-cliente' : 'tipo-busqueda';
    const icon = L.divIcon({
      className: 'highlight-pane-marker',
      html: `<div class="highlight-marker ${tipoClass}"><div class="pulse"></div><div class="pin"></div></div>`,
      iconSize: [36, 48],
      iconAnchor: [18, 44],
      popupAnchor: [0, -40],
    });
    const marker = L.marker([highlight.lat, highlight.lng], {
      icon,
      zIndexOffset: 10000,
      keyboard: false,
    });
    const popupHtml = `
      <h4>${escapeHtml(highlight.label)}</h4>
      ${highlight.sublabel ? `<div class="sub">${escapeHtml(highlight.sublabel)}</div>` : ''}
      <div class="sub" style="margin-top:4px;">
        ${highlight.lat.toFixed(5)}, ${highlight.lng.toFixed(5)}
      </div>
    `;
    marker.bindPopup(popupHtml, { className: 'highlight-popup', autoClose: false });
    marker.addTo(map);
    marker.openPopup();
    markerRef.current = marker;

    return () => {
      if (markerRef.current) {
        map.removeLayer(markerRef.current);
        markerRef.current = null;
      }
    };
  }, [highlight, map]);

  return null;
}

/**
 * Capa permanente con todas las zonas comerciales. Cada feature se pinta con
 * el color de su zona. Solo borde + relleno tenue para que no tape el mapa.
 * No hace fitBounds (no roba el foco al usuario).
 */
function ZonasOverlayLayer({ data }: { data: GeoJSON.FeatureCollection | null }) {
  const map = useMap();
  const layerRef = useRef<L.GeoJSON | null>(null);

  useEffect(() => {
    if (layerRef.current) {
      map.removeLayer(layerRef.current);
      layerRef.current = null;
    }
    if (!data || data.features.length === 0) return;
    const layer = L.geoJSON(data as any, {
      style: (f) => {
        const zona = ((f?.properties as any)?.zona ?? 'Sin clasificar') as keyof typeof COLORES_ZONA;
        const color = COLORES_ZONA[zona] ?? '#94a3b8';
        return {
          color,
          weight: 1.5,
          opacity: 0.7,
          fillColor: color,
          fillOpacity: 0.1,
        };
      },
      interactive: true,
      onEachFeature: (f, l) => {
        const name = (f.properties as any)?.name;
        const zona = (f.properties as any)?.zona;
        if (name) {
          l.bindTooltip(`<strong>${name}</strong><br/><span style="font-size:10px;">${zona}</span>`, {
            sticky: true,
            direction: 'center',
            className: 'boundary-tooltip',
          });
        }
      },
    });
    layer.addTo(map);
    layerRef.current = layer;

    return () => {
      if (layerRef.current) {
        map.removeLayer(layerRef.current);
        layerRef.current = null;
      }
    };
  }, [data, map]);

  return null;
}

/**
 * Capa de polígonos delimitando localidad/partido/provincia/zona seleccionados.
 * Hace fitBounds para que el área quede centrada en pantalla.
 */
function BoundaryLayer({
  boundaries,
  color,
}: {
  boundaries: GeoJSON.FeatureCollection | null;
  color: string;
}) {
  const map = useMap();
  const layerRef = useRef<L.GeoJSON | null>(null);

  useEffect(() => {
    if (layerRef.current) {
      map.removeLayer(layerRef.current);
      layerRef.current = null;
    }
    if (!boundaries || boundaries.features.length === 0) return;
    const layer = L.geoJSON(boundaries as any, {
      style: () => ({
        color,
        weight: 2.5,
        opacity: 0.85,
        fillColor: color,
        fillOpacity: 0.12,
      }),
      interactive: false,
      onEachFeature: (feature, l) => {
        const name = (feature.properties as any)?.name;
        if (name) l.bindTooltip(String(name), { sticky: true, direction: 'center', className: 'boundary-tooltip' });
      },
    });
    layer.addTo(map);
    layerRef.current = layer;

    try {
      const b = layer.getBounds();
      if (b.isValid()) {
        map.fitBounds(b, { padding: [40, 40], maxZoom: 13, animate: true, duration: 0.6 });
      }
    } catch {
      // bounds inválidos, ignorar
    }

    return () => {
      if (layerRef.current) {
        map.removeLayer(layerRef.current);
        layerRef.current = null;
      }
    };
  }, [boundaries, color, map]);

  return null;
}

const TEXTO_APROX: Record<string, string> = {
  aproximado_localidad: 'Ubicación aproximada (centro de localidad)',
  aproximado_partido: 'Ubicación aproximada (centro de partido)',
  aproximado_provincia: 'Ubicación aproximada (centro de provincia)',
};

function buildPopupHtml(c: Cliente): string {
  const linea = (label: string, value?: string | number) =>
    value !== undefined && value !== '' && value !== null
      ? `<div class="field"><strong>${label}:</strong> ${escapeHtml(String(value))}</div>`
      : '';
  const zonaColor = COLORES_ZONA[c.zona ?? 'Sin clasificar'];
  const aprox = TEXTO_APROX[c.estado_geocode];
  return `
    <h3>${escapeHtml(c.nombre_cliente)}</h3>
    <div class="field" style="margin-bottom:6px;">
      <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${zonaColor};margin-right:6px;"></span>
      ${escapeHtml(c.zona ?? 'Sin clasificar')}
    </div>
    ${
      aprox
        ? `<div class="field" style="background:#dbeafe;color:#1e40af;padding:3px 6px;border-radius:4px;margin-bottom:6px;font-size:11px;">⊙ ${escapeHtml(aprox)}</div>`
        : ''
    }
    ${linea('Dirección', c.direccion)}
    ${linea('Localidad', c.localidad)}
    ${linea('Partido', c.partido)}
    ${linea('Provincia', c.provincia)}
    ${linea('Vendedor', c.vendedor)}
    ${linea('Teléfono', c.telefono)}
    ${linea('Email', c.email)}
    ${linea('Observaciones', c.observaciones)}
  `;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default function MapView({ clientes, focus, highlight, boundaries, boundaryColor, zonasOverlay, onClienteClick }: MapViewProps) {
  const clientesGeocodificados = useMemo(
    () => clientes.filter((c) => c.latitud !== undefined && c.longitud !== undefined),
    [clientes]
  );

  return (
    <MapContainer
      center={DEFAULT_CENTER}
      zoom={DEFAULT_ZOOM}
      minZoom={3}
      maxZoom={19}
      scrollWheelZoom
      worldCopyJump
      className="h-full w-full"
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <ZonasOverlayLayer data={zonasOverlay} />
      <BoundaryLayer boundaries={boundaries} color={boundaryColor} />
      <ClusterLayer clientes={clientesGeocodificados} onClienteClick={onClienteClick} />
      <HighlightLayer highlight={highlight} />
      <MapFocus focus={focus} />
    </MapContainer>
  );
}
