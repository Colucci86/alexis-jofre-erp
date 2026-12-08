import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { comprimirImagen } from '../utils/comprimirImagen';

const BUCKET = 'bitacora-fotos';
const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const EXT_BY_TYPE = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

function extensionFor(file) {
  const fromName = file.name && file.name.includes('.')
    ? file.name.split('.').pop().toLowerCase()
    : '';
  return fromName || EXT_BY_TYPE[file.type] || 'jpg';
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Sube una imagen de bitácora y devuelve la URL pública para guardar en foto_url.
 * Si Supabase no está configurado (modo local/demo), devuelve un data URL.
 */
export async function subirFotoBitacora(file, { entidadTipo, entidadId } = {}) {
  if (!file) throw new Error('No se seleccionó ninguna imagen.');
  if (!ALLOWED_TYPES.includes(file.type)) {
    throw new Error('Formato no permitido. Usá JPG, PNG, WEBP o GIF.');
  }

  // Las fotos del celular suelen pesar 5–15 MB: se redimensionan y comprimen
  // antes de validar, para que siempre entren bajo el límite.
  // En modo local la foto se guarda como data URL en localStorage, así que se
  // comprime más agresivo para que entren varias sin agotar la cuota.
  const opts = isSupabaseConfigured && supabase
    ? { maxBytes: MAX_BYTES }
    : { maxBytes: 700 * 1024, maxDim: 1280, quality: 0.7 };
  const foto = await comprimirImagen(file, opts);
  if (foto.size > opts.maxBytes) {
    throw new Error('La imagen supera el límite de 5 MB.');
  }

  if (!isSupabaseConfigured || !supabase) {
    return readAsDataUrl(foto);
  }

  const carpeta = (entidadTipo || 'general').toLowerCase();
  const nombre = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extensionFor(foto)}`;
  const path = `${carpeta}/${entidadId || 'sin-id'}/${nombre}`;

  const { error } = await supabase.storage.from(BUCKET).upload(path, foto, {
    cacheControl: '3600',
    upsert: false,
    contentType: foto.type,
  });
  if (error) throw new Error(error.message || 'No se pudo subir la imagen.');

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

/**
 * Sube varios archivos en secuencia (para no saturar la UI con la compresión).
 * Si alguno falla se sigue con los demás; devuelve las URLs obtenidas y los
 * mensajes de error de los que fallaron.
 *
 * @param {FileList|File[]} files
 * @param {{entidadTipo?: string, entidadId?: string}} ctx
 * @param {(i: number, total: number) => void} [onProgress]
 * @returns {Promise<{urls: string[], errores: string[]}>}
 */
export async function subirFotosBitacora(files, ctx = {}, onProgress) {
  const lista = Array.from(files || []);
  const urls = [];
  const errores = [];
  for (let i = 0; i < lista.length; i++) {
    onProgress?.(i + 1, lista.length);
    try {
      urls.push(await subirFotoBitacora(lista[i], ctx));
    } catch (err) {
      errores.push(err?.message || 'No se pudo subir una imagen.');
    }
  }
  if (urls.length === 0 && errores.length > 0) {
    throw new Error(errores[0]);
  }
  return { urls, errores };
}
