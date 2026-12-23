-- 0223_revertir_devolucion_cubierta_por_nota: quita el vínculo devolución↔nota de crédito y la marca de «pendiente». FRENA (55000) si hay vínculos o devoluciones marcadas: son el registro de un
-- reclamo al proveedor y no se descartan sin decisión del dueño (avisarle antes de correrla).
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas). Repetirla ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0223_revertir_devolucion_cubierta_por_nota.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de 0223 del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_filas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.devolucion_cubierta_por_nota') IS NULL THEN
    RAISE EXCEPTION '0223 no está aplicada (falta su tabla)' USING ERRCODE = '55000';
  END IF;
  SELECT (SELECT count(*) FROM public.devolucion_cubierta_por_nota) + (SELECT count(*) FROM public.devolucion_a_proveedor WHERE nota_pendiente) INTO v_filas;
  IF v_filas > 0 THEN
    RAISE EXCEPTION 'hay devoluciones marcadas o cubiertas por una nota (% filas): no se revierte sin decisión del dueño', v_filas USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TABLE public.devolucion_cubierta_por_nota;
DROP FUNCTION public.devolucion_cubierta_validar_alta();
ALTER TABLE public.devolucion_a_proveedor DROP COLUMN nota_pendiente;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0223_devolucion_cubierta_por_nota.sql';
  END IF;
END
$$;
