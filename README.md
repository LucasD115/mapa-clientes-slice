# Mapa de Clientes — Argentina

Aplicación web para visualizar clientes geolocalizados sobre un mapa interactivo de Argentina, con foco en Buenos Aires (CABA + GBA Norte/Sur/Oeste + Interior).

## Stack

- **Vite + React 18 + TypeScript**
- **Leaflet + react-leaflet** sobre tiles de **OpenStreetMap**
- **leaflet.markercluster** para agrupar clientes cercanos
- **PapaParse** y **xlsx (SheetJS)** para leer CSV/XLSX
- **Nominatim** (OSM) como geocoder, con caché en `localStorage`
- **Tailwind CSS** + **lucide-react** para la UI

Sin claves de API ni dependencias pagas.

## Cómo correrlo

```bash
npm install
npm run dev
```

Abre http://localhost:5173

## Funcionalidades

- **Mapa interactivo** con zoom, pan, atribución y diseño responsive.
- **Búsqueda geográfica** (direcciones, localidades, partidos) priorizada a Argentina, con autocompletado.
- **Carga de clientes** desde CSV o XLSX. Detecta columnas con alias flexibles (`nombre`, `cliente`, `razón_social`…).
- **Geocoding automático** de clientes sin coordenadas, respetando 1 req/seg. Resultados cacheados localmente.
- **Estados de geocoding**: encontrado / dudoso / no encontrado / manual.
- **Zonas comerciales** asignadas automáticamente según partido + provincia.
- **Filtros combinables**: texto libre, vendedor, localidad, partido, provincia, zona.
- **Listado lateral** con clientes visibles según filtros + contador.
- **Click en cliente** centra el mapa y abre la ficha completa.
- **Marker clustering** automático para listas grandes.

## Zonas comerciales

Configuradas en [`src/config/zonas.ts`](src/config/zonas.ts):

- **Zona Oeste BA** — La Matanza, Morón, Ituzaingó, Hurlingham, Tres de Febrero, Merlo, Moreno, etc.
- **Zona Norte BA** — Vicente López, San Isidro, San Fernando, Tigre, San Martín, Malvinas Argentinas, José C. Paz, San Miguel, Pilar, Escobar, Campana, Zárate.
- **Zona Sur BA** — Avellaneda, Lanús, Lomas de Zamora, Quilmes, Berazategui, F. Varela, Alm. Brown, Esteban Echeverría, Ezeiza, La Plata, Berisso, Ensenada.
- **CABA** — Ciudad Autónoma.
- **Interior Buenos Aires** — resto de la provincia.
- **Resto de Argentina** — todas las demás provincias.

Editá ese archivo para mover partidos entre zonas o agregar variantes de escritura. El matching es case-insensitive y tolera tildes.

## Formato del archivo de clientes

Columnas reconocidas (todas opcionales salvo `nombre_cliente`):

| Campo | Alias aceptados |
|---|---|
| `id_cliente` | id, código, código, cod |
| `nombre_cliente` | nombre, cliente, razón_social |
| `direccion` | dirección, domicilio, calle |
| `localidad` | ciudad, barrio |
| `partido` | municipio, departamento |
| `provincia` | estado |
| `codigo_postal` | cp, codpostal |
| `vendedor` | comercial, representante, asesor |
| `telefono` | teléfono, tel, celular |
| `email` | mail, correo |
| `observaciones` | notas, comentarios, obs |
| `latitud` | lat, latitude |
| `longitud` | long, lng, lon, longitude |

Si el cliente trae lat/lng se usan directamente (sin llamar a Nominatim). Si no, se geocodifica con `dirección + localidad + partido + provincia + "Argentina"`.

Hay un CSV de ejemplo en [`public/sample/clientes-ejemplo.csv`](public/sample/clientes-ejemplo.csv).

## Estructura

```
src/
├── App.tsx                       # Layout: sidebar + mapa
├── main.tsx
├── components/
│   ├── MapView.tsx               # Leaflet + clustering + popups
│   ├── FileUploader.tsx          # Upload CSV/XLSX + progreso geocoding
│   ├── GeoSearch.tsx             # Búsqueda Nominatim con debounce
│   ├── Filtros.tsx               # Filtros combinables
│   ├── ClienteList.tsx           # Listado lateral
│   └── Legend.tsx                # Leyenda de zonas
├── config/
│   └── zonas.ts                  # Mapping partido → zona, colores
├── data/
│   └── ClientesSource.ts         # Interfaz para reemplazar por DB real
├── types/
│   └── index.ts
├── utils/
│   ├── strings.ts                # Normalización
│   ├── zonas.ts                  # Asignador de zona
│   ├── parsers.ts                # CSV + XLSX
│   ├── geocoder.ts               # Nominatim + cache
│   └── filtros.ts
└── styles/
    └── index.css
```

## Reemplazar el upload por una base de datos real

`src/data/ClientesSource.ts` define la interfaz `ClientesSource`. Hoy hay una implementación `InMemorySource`. Para conectar contra una API:

```ts
class ApiSource implements ClientesSource {
  async list() {
    const r = await fetch('/api/clientes');
    return r.json();
  }
  // ... resto
}
```

Y cambiá el factory `getClientesSource()`.

## Cache de geocoding

Las consultas a Nominatim se cachean en `localStorage` bajo la clave `geocode-cache-v1`. Para limpiarla, en la consola del navegador:

```js
localStorage.removeItem('geocode-cache-v1');
```

## Limitaciones conocidas

- Nominatim impone rate-limit de **1 req/seg**. Geocodificar 500 clientes nuevos lleva ~8 minutos. El cache evita que se repita.
- No se incluyen polígonos de partidos por defecto (sería muy pesado). Si querés mostrar límites, agregá un GeoJSON en `public/geo/` e importalo en `MapView.tsx` como capa adicional.
- La asignación de zona se basa en `partido` + `provincia`. Si el archivo solo trae dirección/localidad, después del geocoding se podrían derivar via reverse-geocoding (queda para una segunda iteración).
