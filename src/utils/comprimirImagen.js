/**
 * comprimirImagen — redimensiona y comprime fotos (p. ej. las sacadas con el
 * celular, de 5–15 MB) para que entren bajo el límite de subida.
 *
 * Usa canvas puro, sin dependencias. Respeta la orientación EXIF cuando
 * createImageBitmap está disponible, para que la foto no quede girada.
 *
 * @param {File|Blob} file
 * @param {object} [opts]
 * @param {number} [opts.maxDim=1920]  Lado mayor máximo en píxeles.
 * @param {number} [opts.quality=0.82] Calidad JPEG inicial (0–1).
 * @param {number} [opts.maxBytes]     Tamaño máximo final en bytes.
 * @returns {Promise<File>} Imagen lista para subir (JPEG cuando se comprime).
 */
const SIN_COMPRIMIR_HASTA = 1 * 1024 * 1024; // ≤ 1 MB se deja como está
const MAX_BYTES_DEFAULT = 5 * 1024 * 1024;

export async function comprimirImagen(file, opts = {}) {
  const { maxDim = 1920, quality = 0.82, maxBytes = MAX_BYTES_DEFAULT } = opts;
  if (!file) return file;
  if (file.size <= SIN_COMPRIMIR_HASTA) return file;
  // GIF: re-codificar perdería la animación; solo se comprime si no entra.
  if (file.type === 'image/gif' && file.size <= maxBytes) return file;

  const bitmap = await decodeImagen(file);
  try {
    let ancho = bitmap.width;
    let alto = bitmap.height;
    if (!ancho || !alto) throw new Error('No se pudo leer la imagen.');

    const escala = Math.min(1, maxDim / Math.max(ancho, alto));
    ancho = Math.max(1, Math.round(ancho * escala));
    alto = Math.max(1, Math.round(alto * escala));

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No se pudo procesar la imagen.');
    canvas.width = ancho;
    canvas.height = alto;
    ctx.drawImage(bitmap, 0, 0, ancho, alto);

    // Baja calidad y, si hace falta, dimensiones hasta entrar bajo el límite.
    const calidades = [quality, 0.7, 0.6, 0.5];
    let blob = null;
    for (let intento = 0; intento < 8 && (!blob || blob.size > maxBytes); intento++) {
      const q = calidades[Math.min(intento, calidades.length - 1)];
      blob = await toBlob(canvas, 'image/jpeg', q);
      if (blob && blob.size > maxBytes) {
        canvas.width = Math.max(1, Math.round(canvas.width * 0.75));
        canvas.height = Math.max(1, Math.round(canvas.height * 0.75));
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      }
    }
    if (!blob) throw new Error('No se pudo procesar la imagen.');

    const base = (file.name || 'foto').replace(/\.[^.]+$/, '') || 'foto';
    return new File([blob], `${base}.jpg`, {
      type: 'image/jpeg',
      lastModified: file.lastModified || Date.now(),
    });
  } finally {
    if (typeof bitmap.close === 'function') bitmap.close();
  }
}

async function decodeImagen(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      // sigue con el fallback de <img>
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } catch {
    throw new Error('No se pudo leer la imagen. Probá con una foto JPG o PNG.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

function toBlob(canvas, type, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}
