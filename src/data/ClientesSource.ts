import type { Cliente } from '../types';

/**
 * Abstracción del origen de datos de clientes.
 *  - Hoy: implementación que persiste en `localStorage` (sobrevive refresh).
 *  - Mañana: implementación contra una API/Supabase/etc.
 *
 * Para reemplazar la fuente, implementá esta interfaz y cambiá el factory.
 */
export interface ClientesSource {
  list(): Promise<Cliente[]>;
  replaceAll(clientes: Cliente[]): Promise<void>;
  upsert(cliente: Cliente): Promise<void>;
  clear(): Promise<void>;
}

const STORAGE_KEY = 'clientes-v1';

/**
 * Implementación localStorage con cache en memoria + flush diferido.
 * Pensada para 1k-10k clientes (bien dentro de los ~5MB de localStorage).
 */
class LocalStorageSource implements ClientesSource {
  private mem: Cliente[] | null = null;
  private dirty = false;
  private flushHandle: number | null = null;

  private load(): Cliente[] {
    if (this.mem) return this.mem;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      this.mem = raw ? (JSON.parse(raw) as Cliente[]) : [];
    } catch {
      this.mem = [];
    }
    return this.mem;
  }

  private scheduleFlush() {
    this.dirty = true;
    if (this.flushHandle !== null) return;
    this.flushHandle = window.setTimeout(() => {
      this.flushHandle = null;
      if (!this.dirty) return;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.mem ?? []));
        this.dirty = false;
      } catch (err) {
        console.warn('Persisting clientes failed', err);
      }
    }, 1500);
  }

  /** Flush sincrónico — usar antes de operaciones críticas (cerrar pestaña, etc.) */
  flushNow() {
    if (this.flushHandle !== null) {
      window.clearTimeout(this.flushHandle);
      this.flushHandle = null;
    }
    if (!this.dirty) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.mem ?? []));
      this.dirty = false;
    } catch (err) {
      console.warn('Persisting clientes failed', err);
    }
  }

  async list() {
    return [...this.load()];
  }
  async replaceAll(clientes: Cliente[]) {
    this.mem = [...clientes];
    this.scheduleFlush();
  }
  async upsert(c: Cliente) {
    const arr = this.load();
    const i = arr.findIndex((x) => x.id_cliente === c.id_cliente);
    if (i >= 0) arr[i] = c;
    else arr.push(c);
    this.scheduleFlush();
  }
  async clear() {
    this.mem = [];
    this.scheduleFlush();
  }
}

let _instance: LocalStorageSource | null = null;
export function getClientesSource(): LocalStorageSource {
  if (!_instance) {
    _instance = new LocalStorageSource();
    // Guardar antes de cerrar la pestaña si quedó algo dirty
    window.addEventListener('beforeunload', () => _instance?.flushNow());
  }
  return _instance;
}
