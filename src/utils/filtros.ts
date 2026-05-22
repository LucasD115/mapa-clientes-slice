import type { Cliente, FiltrosClientes } from '../types';
import { normalize } from './strings';

export function aplicarFiltros(clientes: Cliente[], f: FiltrosClientes): Cliente[] {
  const texto = normalize(f.texto);
  return clientes.filter((c) => {
    if (f.vendedor && c.vendedor !== f.vendedor) return false;
    if (f.localidad && c.localidad !== f.localidad) return false;
    if (f.partido && c.partido !== f.partido) return false;
    if (f.provincia && c.provincia !== f.provincia) return false;
    if (f.zona && c.zona !== f.zona) return false;
    if (texto) {
      const hay = [
        c.nombre_cliente,
        c.direccion,
        c.localidad,
        c.partido,
        c.vendedor,
        c.email,
        c.telefono,
        c.observaciones,
      ]
        .map(normalize)
        .some((s) => s.includes(texto));
      if (!hay) return false;
    }
    return true;
  });
}
