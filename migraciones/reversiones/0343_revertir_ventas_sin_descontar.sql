-- Reversión de 0343. FRENA si ya hay pendientes resueltos: sin el índice único se podrían resolver (y descontar) dos veces. No borra datos. Correr con el código anterior.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.auditoria_empresa WHERE accion = 'STOCK_SIN_DESCONTAR_RESUELTO') THEN
    RAISE EXCEPTION '0343: hay pendientes marcados como resueltos; sin el índice se podrían repetir' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP INDEX IF EXISTS public.auditoria_empresa_sin_descontar_resuelto_uk;
DROP INDEX IF EXISTS public.auditoria_empresa_stock_sin_descontar_ix;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0343_ventas_sin_descontar.sql';
  END IF;
END
$$;
