import { getSupabaseOrThrow } from '../lib/supabase';
import { handleSupabaseError } from './errors';
import { serializeFotos } from '../utils/bitacoraFotos';

/**
 * Actualiza campos de una entrada de bitácora (fecha/hora del evento, tipo,
 * descripción o adjunto). La columna created_at queda intacta.
 */
export async function updateBitacoraEntrada(id, cambios) {
  const supabase = getSupabaseOrThrow();
  const payload = {};
  if (cambios.fecha !== undefined) payload.fecha = cambios.fecha;
  if (cambios.tipo !== undefined) payload.tipo = cambios.tipo;
  if (cambios.descripcion !== undefined) payload.descripcion = cambios.descripcion;
  if (cambios.fotos !== undefined) payload.foto_url = serializeFotos(cambios.fotos);
  else if (cambios.fotoUrl !== undefined) payload.foto_url = cambios.fotoUrl || null;

  if (Object.keys(payload).length === 0) return;

  const { data, error } = await supabase.from('bitacora').update(payload).eq('id', id).select('id');
  const serviceError = handleSupabaseError(error);
  if (serviceError) throw serviceError;
  // Postgres no informa error cuando una política RLS bloquea el UPDATE:
  // simplemente afecta 0 filas. Lo detectamos y avisamos claro.
  if (!data?.length) {
    throw new Error('No se actualizó ninguna entrada de bitácora. Verificá que exista y que tu usuario tenga permiso.');
  }
}