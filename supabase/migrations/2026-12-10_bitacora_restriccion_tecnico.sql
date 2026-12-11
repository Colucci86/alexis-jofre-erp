-- ==============================================================
-- F2.4 — Restricción para técnicos en bitácora.
--
-- Un técnico no puede cambiar la entidad (entidad_tipo / entidad_id)
-- ni el usuario (usuario_nombre) de una entrada de bitácora existente.
-- Administrador y Administrativo sí pueden (son los únicos que usan
-- la edición completa de entradas).
--
-- Implementación: trigger BEFORE UPDATE con función SECURITY DEFINER.
-- (No se puede hacer solo con RLS: una política WITH CHECK no tiene
-- acceso a los valores viejos de la fila.)
--
-- Aditivo e idempotente: crea función + trigger si no existen.
-- NO modifica políticas existentes. Correr en el SQL Editor de Supabase.
-- ==============================================================

CREATE OR REPLACE FUNCTION public.bitacora_bloquea_cambio_identidad()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF public.get_my_rol() = 'Técnico' THEN
        IF NEW.entidad_tipo IS DISTINCT FROM OLD.entidad_tipo
           OR NEW.entidad_id IS DISTINCT FROM OLD.entidad_id
           OR NEW.usuario_nombre IS DISTINCT FROM OLD.usuario_nombre THEN
            RAISE EXCEPTION 'No podés cambiar la entidad ni el usuario de una entrada de bitácora.';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgname = 'trg_bitacora_bloquea_identidad'
          AND tgrelid = 'public.bitacora'::regclass
          AND NOT tgisinternal
    ) THEN
        CREATE TRIGGER trg_bitacora_bloquea_identidad
            BEFORE UPDATE ON public.bitacora
            FOR EACH ROW
            EXECUTE FUNCTION public.bitacora_bloquea_cambio_identidad();
    END IF;
END $$;

GRANT EXECUTE ON FUNCTION public.bitacora_bloquea_cambio_identidad() TO authenticated;
