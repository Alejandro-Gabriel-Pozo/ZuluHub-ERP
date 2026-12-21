-- 0212_revertir_renglones_pactados: quita el precio pactado por noche (`pacto_de_precio` y `renglon_pactado`) y sus disparadores (también el de `estadia`); la base vuelve a como estaba antes.
-- FRENA (55000) si alguna de las dos tablas tiene filas: son el precio acordado con el huésped y su historia, y no se descartan sin decisión del dueño (avisarle antes de correrla).
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas y la reversión pasaría con datos). Repetirla con la migración ya
-- revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0212_revertir_renglones_pactados.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de esta migración del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_pactos bigint := 0;
  v_renglones bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.renglon_pactado') IS NULL THEN
    RAISE EXCEPTION '0212 no está aplicada (renglon_pactado no existe)' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_pactos FROM public.pacto_de_precio;
  SELECT count(*) INTO v_renglones FROM public.renglon_pactado;
  IF v_pactos > 0 OR v_renglones > 0 THEN
    RAISE EXCEPTION 'hay datos (% pactos, % renglones): no se revierte sin decisión del dueño', v_pactos, v_renglones USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER estadia_precio_coherente ON public.estadia;
DROP TRIGGER renglon_pactado_sin_borrado ON public.renglon_pactado;
DROP TRIGGER renglon_pactado_sin_truncate ON public.renglon_pactado;
DROP TABLE public.renglon_pactado;
DROP TRIGGER pacto_de_precio_sin_borrado ON public.pacto_de_precio;
DROP TRIGGER pacto_de_precio_sin_truncate ON public.pacto_de_precio;
DROP TABLE public.pacto_de_precio;
DROP FUNCTION public.pacto_de_precio_validar_alta();
DROP FUNCTION public.renglon_pactado_validar_alta();
DROP FUNCTION public.renglon_pactado_validar_cambio();
DROP FUNCTION public.estadia_verificar_precio();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0212_renglones_pactados.sql';
  END IF;
END
$$;
