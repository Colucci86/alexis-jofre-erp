export const isSupabaseConfigured = Boolean(
  import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY
);

/** Si Supabase no está configurado, la app opera en modo Demo/Local de forma transparente */
export function shouldUseDemoAuth() {
  // En producción nunca se muestra el login demo, aunque falten las variables
  // de entorno (evita acceso rápido por roles en un deployment mal configurado).
  if (import.meta.env.PROD) return false;
  return !isSupabaseConfigured;
}

export function shouldUseRemoteData() {
  return isSupabaseConfigured;
}
