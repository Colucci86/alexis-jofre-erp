-- ==============================================================
-- Número mínimo de presupuestos: el próximo arranca en 00073.
--
-- Ajusta SOLO la secuencia que usa el trigger auto_presupuesto_numero
-- (migración 009) para que, si el máximo actual es menor que 72, el
-- próximo número asignado sea 00073. No modifica ninguna fila existente.
-- Idempotente: puede correrse más de una vez.
--
-- Correr en el SQL Editor de Supabase DESPUÉS de la migración 011.
-- ==============================================================

DO $$
DECLARE
    v_max INTEGER;
BEGIN
    IF to_regclass('public.presupuestos_numero_seq') IS NULL THEN
        -- La migración 009 no está aplicada: no hay secuencia que sincronizar.
        RETURN;
    END IF;

    SELECT COALESCE(MAX(NULLIF(REGEXP_REPLACE(numero, '\D', '', 'g'), '')::INTEGER), 0)
      INTO v_max
      FROM public.presupuestos;

    -- Próximo nextval = max(máximo actual, 72) + 1 → 00073 (o el que siga
    -- si ya existen números mayores).
    PERFORM setval('public.presupuestos_numero_seq', GREATEST(v_max, 72), true);
END $$;
