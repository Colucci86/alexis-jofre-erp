-- ==============================================================
-- Auditoría 2026-12-08 — H1: política UPDATE faltante en bitacora
--
-- Problema: la tabla public.bitacora tiene RLS habilitado pero solo
-- políticas de SELECT e INSERT (003_rls_policies.sql). La app llama
-- UPDATE (src/services/bitacoraService.js) para corregir fecha/hora y
-- fotos de una entrada → Supabase lo rechaza en producción.
--
-- Esta migración es 100% aditiva: habilita RLS (idempotente) y agrega
-- UNA política UPDATE con la misma lógica de acceso que
-- bitacora_select / bitacora_insert. No elimina ni modifica nada.
--
-- Correr en el SQL Editor de Supabase, después de la migración 012.
-- ==============================================================

ALTER TABLE public.bitacora ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename  = 'bitacora'
          AND policyname = 'bitacora_update'
    ) THEN
        CREATE POLICY bitacora_update ON public.bitacora
            FOR UPDATE TO authenticated
            USING (
                public.is_admin_or_administrativo()
                OR (
                    entidad_tipo = 'Obra'
                    AND public.tecnico_puede_ver_obra(entidad_id)
                )
                OR (
                    entidad_tipo = 'Cliente'
                    AND EXISTS (
                        SELECT 1 FROM public.obras o
                        WHERE o.cliente_id = entidad_id
                          AND o.tecnico_id = public.get_my_tecnico_id()
                    )
                )
            )
            WITH CHECK (
                public.is_admin_or_administrativo()
                OR (
                    entidad_tipo = 'Obra'
                    AND public.tecnico_puede_ver_obra(entidad_id)
                )
                OR (
                    entidad_tipo = 'Cliente'
                    AND EXISTS (
                        SELECT 1 FROM public.obras o
                        WHERE o.cliente_id = entidad_id
                          AND o.tecnico_id = public.get_my_tecnico_id()
                    )
                )
            );
    END IF;
END $$;
