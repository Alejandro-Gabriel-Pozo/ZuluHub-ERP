-- 0197_revertir_devolucion_sin_nota_de_credito: deja la base como estaba con 0194. FRENA (55000) si hay filas en `devolucion_sin_nota_de_credito`: son registros de quién autorizó
-- devolver dinero sin nota de crédito, y no se descartan sin decisión del dueño (avisarle antes de correrla). Con datos, revertir es DESTRUCTIVO y no se hace.
-- Se corre a mano, revisado, en UNA sola transacción y con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas). El ejecutor de migraciones
-- no la aplica. Repetirla con la migración ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0197_revertir_devolucion_sin_nota_de_credito.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de 0197 del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_filas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.devolucion_sin_nota_de_credito') IS NULL THEN
    RAISE EXCEPTION '0197 no está aplicada (devolucion_sin_nota_de_credito no existe)' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_filas FROM public.devolucion_sin_nota_de_credito;
  IF v_filas > 0 THEN
    RAISE EXCEPTION 'hay devoluciones autorizadas sin nota de crédito (% filas): no se revierte sin decisión del dueño', v_filas USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER IF EXISTS devolucion_sin_nota_alta ON public.devolucion_sin_nota_de_credito;
DROP TRIGGER IF EXISTS devolucion_sin_nota_solo_insercion ON public.devolucion_sin_nota_de_credito;
DROP TRIGGER IF EXISTS devolucion_sin_nota_sin_truncate ON public.devolucion_sin_nota_de_credito;
DROP TABLE public.devolucion_sin_nota_de_credito;
DROP FUNCTION public.devolucion_sin_nota_validar_alta();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0197_devolucion_sin_nota_de_credito.sql';
  END IF;
END
$$;
