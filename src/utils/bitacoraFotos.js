/**
 * Helpers para las fotos de bitácora con soporte múltiple sin migración SQL.
 *
 * La columna existente `bitacora.foto_url` (TEXT) guarda:
 *   - null / ''        → sin fotos
 *   - una URL plana    → una sola foto (formato legacy, compat total)
 *   - string JSON      → varias fotos: '["url1","url2"]'
 */

/** Convierte el valor crudo de la columna en un array de URLs. */
export function parseFotos(raw) {
  if (!raw) return [];
  const text = String(raw).trim();
  if (text.startsWith('[')) {
    try {
      const arr = JSON.parse(text);
      if (Array.isArray(arr)) return arr.filter(Boolean).map(String);
    } catch {
      // cae abajo: se trata como URL única
    }
  }
  return [text];
}

/** Convierte un array de URLs en el valor a guardar en foto_url. */
export function serializeFotos(fotos) {
  const list = (fotos || []).filter(Boolean).map(String);
  if (list.length === 0) return null;
  if (list.length === 1) return list[0];
  return JSON.stringify(list);
}

/**
 * Fotos de una entrada de bitácora venga como venga (remoto mapeado con
 * `fotos`, o local legacy con solo `fotoUrl`).
 */
export function getFotos(entry) {
  if (!entry) return [];
  if (Array.isArray(entry.fotos) && entry.fotos.length) {
    return entry.fotos.filter(Boolean).map(String);
  }
  return parseFotos(entry.fotoUrl);
}
