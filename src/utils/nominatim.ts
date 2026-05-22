/**
 * Cola compartida de requests a Nominatim, respetando 1 req/seg.
 * Todos los módulos que hablen con Nominatim deben usar `nominatimFetch`
 * para que el rate-limit sea global (no por módulo).
 */
const MIN_GAP_MS = 1100;
let lastAt = 0;
let chain: Promise<void> = Promise.resolve();

export async function nominatimFetch(url: string, init?: RequestInit): Promise<Response> {
  chain = chain.then(async () => {
    const now = Date.now();
    const wait = lastAt + MIN_GAP_MS - now;
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastAt = Date.now();
  });
  await chain;
  return fetch(url, {
    ...init,
    headers: {
      'Accept-Language': 'es',
      ...(init?.headers ?? {}),
    },
  });
}
