import { getSupabaseOrThrow } from '../lib/supabase';
import { handleSupabaseError } from './errors';
import {
  mapPresupuestoRow, mapPresupuestoToDb, mapPresupuestoItemRow,
} from './mappers';

export async function fetchPresupuestos() {
  const supabase = getSupabaseOrThrow();
  const { data: presupuestos, error } = await supabase
    .from('presupuestos')
    .select('*')
    .order('created_at', { ascending: false });

  const serviceError = handleSupabaseError(error);
  if (serviceError) throw serviceError;
  if (!presupuestos?.length) return [];

  const ids = presupuestos.map(p => p.id);
  const { data: items, error: itemsError } = await supabase
    .from('presupuesto_items')
    .select('*')
    .in('presupuesto_id', ids);

  const itemsServiceError = handleSupabaseError(itemsError);
  if (itemsServiceError) throw itemsServiceError;

  const itemsByPres = new Map();
  (items || []).forEach(item => {
    if (!itemsByPres.has(item.presupuesto_id)) itemsByPres.set(item.presupuesto_id, []);
    itemsByPres.get(item.presupuesto_id).push(mapPresupuestoItemRow(item));
  });

  return presupuestos.map(row => mapPresupuestoRow(row, itemsByPres.get(row.id) || []));
}

export async function createPresupuesto(presupuesto) {
  const supabase = getSupabaseOrThrow();
  const { items, ...header } = presupuesto;

  const { data, error } = await supabase
    .from('presupuestos')
    .insert(mapPresupuestoToDb(header))
    .select('*')
    .single();

  const serviceError = handleSupabaseError(error);
  if (serviceError) throw serviceError;

  if (items?.length) {
    const itemsPayload = items.map(item => ({
      presupuesto_id: data.id,
      descripcion: item.descripcion,
      cantidad: Number(item.cantidad || 0),
      precio_unitario: Number(item.precioUnitario || 0),
      total: Number(item.total || 0),
    }));
    try {
      // defaultToNull: false → "Prefer: missing=default": el id lo genera la BD
      // (si no, PostgREST lo setea en NULL y viola la clave primaria).
      const { error: itemsError } = await supabase
        .from('presupuesto_items')
        .insert(itemsPayload, { defaultToNull: false });
      const itemsServiceError = handleSupabaseError(itemsError);
      if (itemsServiceError) throw itemsServiceError;
    } catch (itemsError) {
      // Limpieza best-effort: no dejar el encabezado sin partidas.
      const { error: cleanupError } = await supabase
        .from('presupuestos')
        .delete()
        .eq('id', data.id);
      if (cleanupError) {
        console.warn('[presupuestosService] No se pudo eliminar el encabezado huérfano:', cleanupError);
      }
      throw itemsError;
    }
  }

  return mapPresupuestoRow(data, uiItemsToRows(items));
}

/** Convierte ítems en formato UI (camelCase) a filas de la tabla (snake_case). */
function uiItemsToRows(items) {
  return (items || []).map(item => ({
    id: item.id,
    descripcion: item.descripcion,
    cantidad: item.cantidad,
    precio_unitario: item.precioUnitario,
    total: item.total,
  }));
}

export async function updatePresupuesto(id, presupuesto) {
  const supabase = getSupabaseOrThrow();
  const { items, ...header } = presupuesto;

  const { data, error } = await supabase
    .from('presupuestos')
    .update(mapPresupuestoToDb({ ...header, id }))
    .eq('id', id)
    .select('*')
    .single();

  const serviceError = handleSupabaseError(error);
  if (serviceError) throw serviceError;

  if (items) {
    // 1) Ítems existentes (para distinguir cuáles actualizar y cuáles borrar)
    const { data: actuales, error: readError } = await supabase
      .from('presupuesto_items')
      .select('id')
      .eq('presupuesto_id', id);
    const readServiceError = handleSupabaseError(readError);
    if (readServiceError) throw readServiceError;

    const idsExistentes = new Set((actuales || []).map(r => r.id));
    const idsQuedan = new Set(items.map(i => i.id).filter(idItem => idsExistentes.has(idItem)));

    // 2) Upsert ANTES de borrar nada: si falla, las partidas originales siguen intactas.
    // defaultToNull: false envía "Prefer: missing=default" → PostgREST usa el
    // DEFAULT de la columna (uuid_generate_v4) para el id de las líneas nuevas,
    // en vez de setearlo en NULL y violar la clave primaria.
    if (items.length) {
      const itemsPayload = items.map(item => ({
        ...(item.id && idsExistentes.has(item.id) ? { id: item.id } : {}),
        presupuesto_id: id,
        descripcion: item.descripcion,
        cantidad: Number(item.cantidad || 0),
        precio_unitario: Number(item.precioUnitario || 0),
        total: Number(item.total || 0),
      }));
      const { error: itemsError } = await supabase
        .from('presupuesto_items')
        .upsert(itemsPayload, { onConflict: 'id', defaultToNull: false });
      const itemsServiceError = handleSupabaseError(itemsError);
      if (itemsServiceError) throw itemsServiceError;
    }

    // 3) Recién ahora se borran solo las líneas que el usuario quitó, con error chequeado.
    const aBorrar = [...idsExistentes].filter(idItem => !idsQuedan.has(idItem));
    if (aBorrar.length) {
      const { error: deleteError } = await supabase
        .from('presupuesto_items')
        .delete()
        .in('id', aBorrar)
        .eq('presupuesto_id', id);
      const deleteServiceError = handleSupabaseError(deleteError);
      if (deleteServiceError) throw deleteServiceError;
    }
  }

  return mapPresupuestoRow(data, uiItemsToRows(items));
}

export async function deletePresupuesto(id) {
  const supabase = getSupabaseOrThrow();
  const { error } = await supabase.from('presupuestos').delete().eq('id', id);
  const serviceError = handleSupabaseError(error);
  if (serviceError) throw serviceError;
}

export async function convertPresupuestoToObra(presupuestoId) {
  const supabase = getSupabaseOrThrow();
  const { data, error } = await supabase.rpc('convertir_presupuesto_a_obra', {
    p_presupuesto_id: presupuestoId,
  });

  const serviceError = handleSupabaseError(error);
  if (serviceError) throw serviceError;

  if (!data?.success) {
    throw new Error(data?.error || 'No se pudo convertir el presupuesto.');
  }

  return data;
}
