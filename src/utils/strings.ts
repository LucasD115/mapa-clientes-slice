/**
 * Normaliza strings: lowercase, sin tildes, trim, espacios compactos.
 * Util para matchear partidos/localidades con variaciones de escritura.
 */
export function normalize(s: string | undefined | null): string {
  if (!s) return '';
  return s
    .toString()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function isBlank(s: string | undefined | null): boolean {
  return !s || !s.toString().trim();
}
